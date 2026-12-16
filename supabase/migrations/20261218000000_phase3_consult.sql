-- =====================================================================
-- Phase 3: AI経営相談（相談・メッセージ・月の利用上限）
--
-- 方針
--   - 相談の履歴は「相談した本人だけ」が見られる（同じ企業の他メンバーにも見えない）。
--   - 書き込みはすべて関数（RPC）経由。利用者が表を直接書き換えることはできない。
--   - 企業ごとに「月あたりの相談回数の上限」を設け、関数の中で必ず確認する。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 企業ごとの月の上限（企業管理者も画面からは変更不可。運営側が SQL で変更する）
-- ---------------------------------------------------------------------
alter table public.organizations
  add column ai_monthly_limit int not null default 300
    check (ai_monthly_limit between 0 and 100000);
-- 既存の GRANT は update(name) のみなので、この列は利用者から変更できない。

create type public.message_role   as enum ('user', 'assistant');
create type public.message_status as enum ('ok', 'error');

-- ---------------------------------------------------------------------
-- conversations: 相談（1つのスレッド）
-- ---------------------------------------------------------------------
create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  title           text not null check (char_length(title) between 1 and 100),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, organization_id)
);
create index conversations_owner_idx
  on public.conversations (organization_id, user_id, updated_at desc);

-- ---------------------------------------------------------------------
-- conversation_messages: 相談の中の1つ1つの発言
-- ---------------------------------------------------------------------
create table public.conversation_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  organization_id uuid not null,
  role            public.message_role not null,
  content         text not null check (char_length(content) between 1 and 20000),
  status          public.message_status not null default 'ok',
  -- AI が参照した資料の一覧（[{documentId, title, chunkIndex}]）
  sources         jsonb not null default '[]'::jsonb
                    check (jsonb_typeof(sources) = 'array'),
  model           text check (model is null or char_length(model) <= 100),
  input_tokens    int check (input_tokens is null or input_tokens >= 0),
  output_tokens   int check (output_tokens is null or output_tokens >= 0),
  -- AI の回答が、どの質問への回答か
  reply_to        uuid references public.conversation_messages (id) on delete cascade,
  created_at      timestamptz not null default now(),
  foreign key (conversation_id, organization_id)
    references public.conversations (id, organization_id) on delete cascade,
  check ((role = 'user') = (reply_to is null))
);
create index conversation_messages_conv_idx
  on public.conversation_messages (conversation_id, created_at);
create index conversation_messages_usage_idx
  on public.conversation_messages (organization_id, created_at) where role = 'user';
-- 1つの質問に回答は1つだけ
create unique index conversation_messages_one_reply
  on public.conversation_messages (reply_to) where reply_to is not null;

-- ---------------------------------------------------------------------
-- 内部用の関数
-- ---------------------------------------------------------------------
-- 今月（日本時間）の始まり
create function private.month_start() returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('month', now() at time zone 'Asia/Tokyo')) at time zone 'Asia/Tokyo';
$$;

-- 自分の相談であることを確かめて行ロックする（見つからなければ P0002）
create function private.lock_own_conversation(p_conversation uuid)
returns public.conversations
language plpgsql security definer set search_path = '' as $$
declare
  v public.conversations;
begin
  select * into v from public.conversations c
  where c.id = p_conversation
    and c.user_id = (select auth.uid())
    and public.is_org_member(c.organization_id)
  for update;
  if not found then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  return v;
end $$;
revoke all on function private.lock_own_conversation(uuid) from public;

-- ---------------------------------------------------------------------
-- RPC: 相談を作る
-- ---------------------------------------------------------------------
create function public.create_conversation(p_org uuid, p_title text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_title text := left(btrim(coalesce(p_title, ''), E' \t\n　'), 100);
  v_id uuid;
begin
  if (select auth.uid()) is null or not public.is_org_member(p_org) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if v_title = '' then
    v_title := '新しい相談';
  end if;
  insert into public.conversations (organization_id, user_id, title)
  values (p_org, (select auth.uid()), v_title)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- RPC: 質問を追加する（ここで月の上限を確認する）
-- ---------------------------------------------------------------------
create function public.add_user_message(p_conversation uuid, p_content text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_conv  public.conversations;
  v_text  text := btrim(coalesce(p_content, ''), E' \t\n　');
  v_limit int;
  v_used  int;
  v_id    uuid;
begin
  v_conv := private.lock_own_conversation(p_conversation);

  if char_length(v_text) not between 1 and 4000 then
    raise exception 'invalid message' using errcode = '22023';
  end if;

  -- 回答待ちの質問があるときは送れない（二重送信の防止。5分たったものは無視）
  if exists (
    select 1 from public.conversation_messages q
    where q.conversation_id = v_conv.id
      and q.role = 'user'
      and q.created_at > now() - interval '5 minutes'
      and not exists (select 1 from public.conversation_messages a where a.reply_to = q.id)
  ) then
    raise exception 'previous message pending' using errcode = 'P0001';
  end if;

  -- 企業の行をロックして、同時に送られても上限を超えないようにする
  select o.ai_monthly_limit into v_limit
  from public.organizations o
  where o.id = v_conv.organization_id
  for no key update;

  select count(*) into v_used
  from public.conversation_messages m
  where m.organization_id = v_conv.organization_id
    and m.role = 'user'
    and m.created_at >= private.month_start();

  if v_used >= v_limit then
    raise exception 'monthly ai limit reached' using errcode = 'P0001';
  end if;

  insert into public.conversation_messages (conversation_id, organization_id, role, content)
  values (v_conv.id, v_conv.organization_id, 'user', v_text)
  returning id into v_id;

  update public.conversations set updated_at = now() where id = v_conv.id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- RPC: AI の回答を記録する（自分の質問で、まだ回答が無いものにだけ）
-- ---------------------------------------------------------------------
create function public.add_assistant_message(
  p_user_message  uuid,
  p_content       text,
  p_status        public.message_status,
  p_sources       jsonb,
  p_model         text,
  p_input_tokens  int,
  p_output_tokens int
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_q   public.conversation_messages;
  v_id  uuid;
  v_src jsonb := coalesce(p_sources, '[]'::jsonb);
begin
  select m.* into v_q
  from public.conversation_messages m
  join public.conversations c
    on c.id = m.conversation_id and c.organization_id = m.organization_id
  where m.id = p_user_message
    and m.role = 'user'
    and c.user_id = (select auth.uid())
    and public.is_org_member(c.organization_id)
  for update of m;
  if not found then
    raise exception 'message not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.conversation_messages a where a.reply_to = v_q.id) then
    raise exception 'already answered' using errcode = 'P0001';
  end if;

  if jsonb_typeof(v_src) <> 'array' or jsonb_array_length(v_src) > 50
     or octet_length(v_src::text) > 20000 then
    raise exception 'invalid sources' using errcode = '22023';
  end if;

  insert into public.conversation_messages (
    conversation_id, organization_id, role, content, status, sources,
    model, input_tokens, output_tokens, reply_to
  ) values (
    v_q.conversation_id, v_q.organization_id, 'assistant', p_content,
    coalesce(p_status, 'ok'), v_src,
    p_model, p_input_tokens, p_output_tokens, v_q.id
  )
  returning id into v_id;

  update public.conversations set updated_at = now() where id = v_q.conversation_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- RPC: 今月の利用状況（企業メンバーなら誰でも見られる。件数だけで中身は見えない）
-- ---------------------------------------------------------------------
create function public.get_ai_usage(p_org uuid)
returns table (used int, monthly_limit int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_member(p_org) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return query
  select
    (select count(*)::int from public.conversation_messages m
      where m.organization_id = p_org and m.role = 'user'
        and m.created_at >= private.month_start()),
    (select o.ai_monthly_limit from public.organizations o where o.id = p_org);
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.conversations         enable row level security;
alter table public.conversation_messages enable row level security;

-- 相談: 本人（かつ今も企業メンバー）だけが見る・名前を変える・削除する
create policy conversations_select on public.conversations
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_org_member(organization_id));
create policy conversations_update on public.conversations
  for update to authenticated
  using (user_id = (select auth.uid()) and public.is_org_member(organization_id))
  with check (user_id = (select auth.uid()) and public.is_org_member(organization_id));
create policy conversations_delete on public.conversations
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_org_member(organization_id));

-- 発言: 自分の相談の中のものだけ見られる
create policy conversation_messages_select on public.conversation_messages
  for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and c.organization_id = conversation_messages.organization_id
      and c.user_id = (select auth.uid())
      and public.is_org_member(c.organization_id)
  ));

-- ---------------------------------------------------------------------
-- 権限（GRANT）
-- ---------------------------------------------------------------------
revoke all on public.conversations, public.conversation_messages from anon, authenticated;
grant select, delete on public.conversations to authenticated;
grant update (title) on public.conversations to authenticated;
grant select on public.conversation_messages to authenticated;

revoke all on function public.create_conversation(uuid, text) from public, anon;
revoke all on function public.add_user_message(uuid, text) from public, anon;
revoke all on function public.add_assistant_message(uuid, text, public.message_status, jsonb, text, int, int) from public, anon;
revoke all on function public.get_ai_usage(uuid) from public, anon;
grant execute on function public.create_conversation(uuid, text) to authenticated;
grant execute on function public.add_user_message(uuid, text) to authenticated;
grant execute on function public.add_assistant_message(uuid, text, public.message_status, jsonb, text, int, int) to authenticated;
grant execute on function public.get_ai_usage(uuid) to authenticated;
