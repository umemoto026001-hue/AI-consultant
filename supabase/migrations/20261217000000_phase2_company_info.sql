-- =====================================================================
-- Phase 2: 企業情報管理（プロフィール・経営目標・資料・資料の本文）
-- 設計: docs/02-phase2-design.md
--
-- 権限（決定事項1）:
--   * 閲覧・編集はメンバー全員。資料の削除は企業管理者のみ。
-- 資料（決定事項2〜4）:
--   * 1ファイル 10MB まで。差し替えたら古い版のファイルと本文は削除。
--   * 本文の保存・状態の変更は関数（RPC）経由のみ。表への直接書き込みは不可。
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------
-- 共通: 更新者を自動で記録（利用者が送った値は信用しない）
-- ---------------------------------------------------------------------
create function public.set_updated_by() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;

revoke execute on function public.set_updated_by() from public, anon, authenticated;

-- =====================================================================
-- company_profiles: 企業プロフィール（1企業1行）
-- =====================================================================
create table public.company_profiles (
  organization_id       uuid primary key references public.organizations (id) on delete cascade,
  industry              text check (char_length(industry) <= 100),
  founded_on            date,
  business_summary      text check (char_length(business_summary) <= 10000),
  founding_story        text check (char_length(founding_story) <= 10000),
  mission               text check (char_length(mission) <= 10000),
  vision                text check (char_length(vision) <= 10000),
  "values"              text check (char_length("values") <= 10000),
  decision_criteria     text check (char_length(decision_criteria) <= 10000),
  priorities            text check (char_length(priorities) <= 10000),
  things_to_avoid       text check (char_length(things_to_avoid) <= 10000),
  business_plan         text check (char_length(business_plan) <= 10000),
  customers             text check (char_length(customers) <= 10000),
  revenue_model         text check (char_length(revenue_model) <= 10000),
  market_overview       text check (char_length(market_overview) <= 10000),
  competitors           text check (char_length(competitors) <= 10000),
  organization_overview text check (char_length(organization_overview) <= 10000),
  financial_overview    text check (char_length(financial_overview) <= 10000),
  updated_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create trigger company_profiles_set_updated_by
  before insert or update on public.company_profiles
  for each row execute function public.set_updated_by();

-- =====================================================================
-- goals: 経営目標
-- =====================================================================
create type public.goal_category as enum ('revenue', 'profit', 'customers', 'organization', 'other');
create type public.goal_horizon  as enum ('1y', '3y', '5y', 'other');
create type public.goal_status   as enum ('active', 'achieved', 'cancelled');

create table public.goals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  category        public.goal_category not null default 'other',
  horizon         public.goal_horizon not null default '1y',
  target_value    numeric check (target_value is null or abs(target_value) < 1e15),
  unit            text check (char_length(unit) <= 20),
  due_on          date,
  note            text check (char_length(note) <= 5000),
  status          public.goal_status not null default 'active',
  created_by      uuid default auth.uid() references auth.users (id) on delete set null,
  updated_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index goals_org_idx on public.goals (organization_id, horizon);

create trigger goals_set_updated_by
  before insert or update on public.goals
  for each row execute function public.set_updated_by();

-- =====================================================================
-- company_documents: アップロード資料
-- =====================================================================
create type public.document_status as enum ('uploaded', 'processing', 'ready', 'failed');

create table public.company_documents (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  title             text not null check (char_length(btrim(title)) between 1 and 200),
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  mime_type         text not null,
  size_bytes        bigint not null check (size_bytes between 1 and 10485760),
  version           int not null default 1 check (version >= 1),
  storage_path      text not null unique,
  status            public.document_status not null default 'uploaded',
  error_message     text,
  char_count        int,
  chunk_count       int,
  uploaded_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- document_chunks から「同じ企業の資料」であることを強制するため
  unique (id, organization_id)
);

create index company_documents_org_idx on public.company_documents (organization_id, created_at desc);

create trigger company_documents_set_updated_at
  before update on public.company_documents
  for each row execute function public.set_updated_at();

-- =====================================================================
-- document_chunks: 資料本文の断片（検索・AI 参照用）
-- =====================================================================
create table public.document_chunks (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  document_id     uuid not null,
  chunk_index     int not null check (chunk_index >= 0),
  content         text not null check (char_length(content) between 1 and 4000),
  embedding       jsonb,  -- Phase 3 で「意味の検索」に使う予定（型は Phase 3 で決定）
  created_at      timestamptz not null default now(),
  foreign key (document_id, organization_id)
    references public.company_documents (id, organization_id) on delete cascade,
  unique (document_id, chunk_index)
);

create index document_chunks_org_idx on public.document_chunks (organization_id);
create index document_chunks_content_trgm_idx
  on public.document_chunks using gin (content extensions.gin_trgm_ops);

-- =====================================================================
-- 資料の処理（RPC）
-- =====================================================================

-- 許可するファイル形式（拡張子 → MIME タイプ）
create function private.document_extension(p_mime text) returns text
language sql immutable set search_path = '' as $$
  select case p_mime
    when 'application/pdf' then 'pdf'
    when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then 'docx'
    when 'text/plain' then 'txt'
    when 'text/csv' then 'csv'
  end;
$$;

-- 共通チェック: 資料を行ロック付きで取得し、所属を確認する
create function private.lock_document_for_member(p_doc uuid) returns public.company_documents
language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.company_documents;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_doc from public.company_documents d where d.id = p_doc for update;
  if not found or not public.is_org_member(v_doc.organization_id) then
    -- 他社の資料が存在するかどうかも分からないようにする
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  return v_doc;
end $$;

revoke execute on function private.document_extension(text) from public, anon, authenticated;
revoke execute on function private.lock_document_for_member(uuid) from public, anon, authenticated;

-- 資料の登録（ファイルをアップロードする前に呼ぶ）。保存先のパスを返す。
create function public.create_document(
  p_org      uuid,
  p_title    text,
  p_filename text,
  p_mime     text,
  p_size     bigint
) returns table (id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_id  uuid := gen_random_uuid();
  v_ext text := private.document_extension(p_mime);
  v_path text;
begin
  if auth.uid() is null or not public.is_org_member(p_org) then
    raise exception 'not a member of this organization' using errcode = '42501';
  end if;
  if v_ext is null then
    raise exception 'unsupported file type' using errcode = 'P0001';
  end if;
  if p_size is null or p_size < 1 or p_size > 10485760 then
    raise exception 'file too large' using errcode = 'P0001';
  end if;

  v_path := p_org::text || '/' || v_id::text || '/v1.' || v_ext;

  insert into public.company_documents
    (id, organization_id, title, original_filename, mime_type, size_bytes, storage_path, uploaded_by)
  values
    (v_id, p_org, btrim(coalesce(nullif(btrim(p_title), ''), p_filename)), p_filename,
     p_mime, p_size, v_path, auth.uid());

  return query select v_id, v_path;
end $$;

-- 資料の差し替え（新しい版のファイルをアップロードする前に呼ぶ）
--   古い版の本文はこの時点で削除し、古い版と新しい版が混ざらないようにする。
--   古い版のファイルは、アプリが Storage から削除する（previous_storage_path）。
create function public.start_document_replace(
  p_doc      uuid,
  p_filename text,
  p_mime     text,
  p_size     bigint
) returns table (storage_path text, previous_storage_path text, version int)
language plpgsql security definer set search_path = '' as $$
declare
  v_doc  public.company_documents := private.lock_document_for_member(p_doc);
  v_ext  text := private.document_extension(p_mime);
  v_path text;
begin
  if v_ext is null then
    raise exception 'unsupported file type' using errcode = 'P0001';
  end if;
  if p_size is null or p_size < 1 or p_size > 10485760 then
    raise exception 'file too large' using errcode = 'P0001';
  end if;
  if v_doc.status = 'processing' then
    raise exception 'document is being processed' using errcode = 'P0001';
  end if;

  v_path := v_doc.organization_id::text || '/' || v_doc.id::text || '/v'
            || (v_doc.version + 1)::text || '.' || v_ext;

  delete from public.document_chunks c where c.document_id = v_doc.id;

  update public.company_documents d
  set original_filename = p_filename,
      mime_type = p_mime,
      size_bytes = p_size,
      version = v_doc.version + 1,
      storage_path = v_path,
      status = 'uploaded',
      error_message = null,
      char_count = null,
      chunk_count = null,
      uploaded_by = auth.uid()
  where d.id = v_doc.id;

  return query select v_path, v_doc.storage_path, v_doc.version + 1;
end $$;

-- 読み取り開始（ファイルのアップロード完了後に呼ぶ）。読み取るファイルのパスを返す。
create function public.begin_document_processing(p_doc uuid, p_version int)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.company_documents := private.lock_document_for_member(p_doc);
begin
  if v_doc.version <> p_version then
    raise exception 'document version changed' using errcode = 'P0001';
  end if;
  if v_doc.status not in ('uploaded', 'failed') then
    raise exception 'document is not waiting for processing' using errcode = 'P0001';
  end if;

  update public.company_documents d
  set status = 'processing', error_message = null
  where d.id = v_doc.id;

  return v_doc.storage_path;
end $$;

-- 読み取り完了: 本文の断片をまとめて保存し、検索可能にする
create function public.complete_document_processing(
  p_doc     uuid,
  p_version int,
  p_chunks  text[]
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.company_documents := private.lock_document_for_member(p_doc);
  v_count int := coalesce(array_length(p_chunks, 1), 0);
begin
  if v_doc.version <> p_version or v_doc.status <> 'processing' then
    raise exception 'document version changed' using errcode = 'P0001';
  end if;
  if v_count = 0 then
    raise exception 'no text' using errcode = 'P0001';
  end if;
  if v_count > 2000 then
    raise exception 'too many chunks' using errcode = 'P0001';
  end if;

  delete from public.document_chunks c where c.document_id = v_doc.id;

  insert into public.document_chunks (organization_id, document_id, chunk_index, content)
  select v_doc.organization_id, v_doc.id, t.ord - 1, t.content
  from unnest(p_chunks) with ordinality as t(content, ord);

  update public.company_documents d
  set status = 'ready',
      error_message = null,
      chunk_count = v_count,
      char_count = (select coalesce(sum(char_length(x)), 0) from unnest(p_chunks) as x)
  where d.id = v_doc.id;
end $$;

-- 読み取り失敗: 理由を記録する（本文は保存しない）
create function public.fail_document_processing(
  p_doc     uuid,
  p_version int,
  p_message text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.company_documents := private.lock_document_for_member(p_doc);
begin
  if v_doc.version <> p_version then
    return; -- すでに新しい版に差し替えられている
  end if;
  delete from public.document_chunks c where c.document_id = v_doc.id;
  update public.company_documents d
  set status = 'failed', error_message = left(p_message, 500)
  where d.id = v_doc.id;
end $$;

-- 資料本文のキーワード検索（RLS が効く security invoker。他社の本文は対象外）
--   空白で区切った語をすべて含む断片を返す。
create function public.search_document_chunks(
  p_org   uuid,
  p_query text,
  p_limit int default 20
) returns table (
  chunk_id       uuid,
  document_id    uuid,
  document_title text,
  chunk_index    int,
  content        text
)
language sql stable security invoker set search_path = '' as $$
  with terms as (
    select replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') as term
    from regexp_split_to_table(btrim(coalesce(p_query, ''), E' \t\n\u3000'), '[\s\u3000]+') as t
    where t <> ''
    limit 5
  )
  select c.id, c.document_id, d.title, c.chunk_index, c.content
  from public.document_chunks c
  join public.company_documents d
    on d.id = c.document_id and d.organization_id = c.organization_id
  where c.organization_id = p_org
    and d.status = 'ready'
    and exists (select 1 from terms)
    and not exists (
      select 1 from terms where c.content not ilike '%' || terms.term || '%'
    )
  order by d.updated_at desc, c.chunk_index
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.company_profiles  enable row level security;
alter table public.goals             enable row level security;
alter table public.company_documents enable row level security;
alter table public.document_chunks   enable row level security;

-- company_profiles: メンバー全員が閲覧・作成・更新（削除は企業ごとのみ）
create policy company_profiles_select on public.company_profiles
  for select to authenticated using (public.is_org_member(organization_id));
create policy company_profiles_insert on public.company_profiles
  for insert to authenticated with check (public.is_org_member(organization_id));
create policy company_profiles_update on public.company_profiles
  for update to authenticated
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

-- goals: メンバー全員が閲覧・追加・更新・削除
create policy goals_select on public.goals
  for select to authenticated using (public.is_org_member(organization_id));
create policy goals_insert on public.goals
  for insert to authenticated with check (public.is_org_member(organization_id));
create policy goals_update on public.goals
  for update to authenticated
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));
create policy goals_delete on public.goals
  for delete to authenticated using (public.is_org_member(organization_id));

-- company_documents: メンバー全員が閲覧・資料名の変更、削除は企業管理者のみ
create policy company_documents_select on public.company_documents
  for select to authenticated using (public.is_org_member(organization_id));
create policy company_documents_update on public.company_documents
  for update to authenticated
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));
create policy company_documents_delete on public.company_documents
  for delete to authenticated using (public.is_org_admin(organization_id));

-- document_chunks: メンバーは閲覧のみ（書き込みは関数経由のみ）
create policy document_chunks_select on public.document_chunks
  for select to authenticated using (public.is_org_member(organization_id));

-- =====================================================================
-- 権限（GRANT）
-- =====================================================================
revoke all on public.company_profiles, public.goals, public.company_documents,
              public.document_chunks
  from anon, authenticated;

grant select, insert on public.company_profiles to authenticated;
grant update (industry, founded_on, business_summary, founding_story, mission, vision,
              "values", decision_criteria, priorities, things_to_avoid, business_plan,
              customers, revenue_model, market_overview, competitors,
              organization_overview, financial_overview)
  on public.company_profiles to authenticated;

grant select, delete on public.goals to authenticated;
grant insert (organization_id, title, category, horizon, target_value, unit, due_on, note, status)
  on public.goals to authenticated;
grant update (title, category, horizon, target_value, unit, due_on, note, status)
  on public.goals to authenticated;

grant select, delete on public.company_documents to authenticated;
grant update (title) on public.company_documents to authenticated;

grant select on public.document_chunks to authenticated;

revoke execute on function
  public.create_document(uuid, text, text, text, bigint),
  public.start_document_replace(uuid, text, text, bigint),
  public.begin_document_processing(uuid, int),
  public.complete_document_processing(uuid, int, text[]),
  public.fail_document_processing(uuid, int, text),
  public.search_document_chunks(uuid, text, int)
  from public, anon, authenticated;

grant execute on function
  public.create_document(uuid, text, text, text, bigint),
  public.start_document_replace(uuid, text, text, bigint),
  public.begin_document_processing(uuid, int),
  public.complete_document_processing(uuid, int, text[]),
  public.fail_document_processing(uuid, int, text),
  public.search_document_chunks(uuid, text, int)
  to authenticated;

-- =====================================================================
-- Storage: 資料ファイルの置き場（非公開・1ファイル10MBまで）
--   パス: <企業ID>/<資料ID>/v<版>.<拡張子>
-- =====================================================================

-- パスの先頭（企業ID）を取り出す。形式が不正なら null（= 拒否）
create function public.storage_path_org_id(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case
    when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end;
$$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'company-documents', 'company-documents', false, 10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/csv'
  ]
)
on conflict (id) do nothing;

-- 閲覧: 自社のフォルダのファイルのみ
create policy company_documents_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'company-documents'
    and public.is_org_member(public.storage_path_org_id(name))
  );

-- アップロード: 登録済みで「受付」状態の資料の、決められたパスにだけ置ける
create policy company_documents_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'company-documents'
    and exists (
      select 1 from public.company_documents d
      where d.storage_path = name
        and d.status = 'uploaded'
        and public.is_org_member(d.organization_id)
    )
  );

-- 削除: 企業管理者、または（メンバーなら）差し替え後の古い版など、
--       現在どの資料にも使われていないファイルのみ
create policy company_documents_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'company-documents'
    and public.is_org_member(public.storage_path_org_id(name))
    and (
      public.is_org_admin(public.storage_path_org_id(name))
      or not exists (
        select 1 from public.company_documents d where d.storage_path = name
      )
    )
  );
