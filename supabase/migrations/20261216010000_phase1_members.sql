-- =====================================================================
-- Phase 1 ステップ5: メンバー招待・管理のための追加
--
--   * profiles.email: メンバー一覧で相手を識別するためのメールアドレス
--     （auth.users から自動で写す。本人も直接は書き換えられない）
--   * get_invitation_preview: 招待リンクを開いた人に企業名を見せる
--   * list_my_invitations / accept_invitation_by_id:
--     登録直後に、自分宛ての招待を一覧から受諾できるようにする
--     （招待リンクを失っても参加できるようにするため）
-- =====================================================================

-- 公開 API（PostgREST）に出さない内部用スキーマ
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- profiles.email
-- ---------------------------------------------------------------------
alter table public.profiles add column email text;

update public.profiles p
set email = lower(u.email)
from auth.users u
where u.id = p.id;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, email)
  values (
    new.id,
    nullif(left(new.raw_user_meta_data ->> 'display_name', 100), ''),
    lower(new.email)
  );
  return new;
end $$;

create function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

revoke execute on function public.handle_user_email_change() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 内部処理: 招待の受諾（トークン・ID の両方の受諾から使う）
-- ---------------------------------------------------------------------
create function private.accept_invitation_row(p_invitation_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_inv   public.organization_invitations;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = v_uid;

  select * into v_inv
  from public.organization_invitations i
  where i.id = p_invitation_id
  for update;

  if not found
     or v_inv.accepted_at is not null
     or v_inv.expires_at < now()
     or v_inv.email <> v_email then
    raise exception 'invalid or expired invitation' using errcode = 'P0001';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_inv.organization_id, v_uid, v_inv.role)
  on conflict (organization_id, user_id) do nothing;

  update public.organization_invitations
  set accepted_at = now(), accepted_by = v_uid
  where id = v_inv.id;

  return v_inv.organization_id;
end $$;

revoke execute on function private.accept_invitation_row(uuid) from public, anon, authenticated;

-- 既存のトークン受諾も内部処理を使うように置き換える（動作は同じ）
create or replace function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select i.id into v_id
  from public.organization_invitations i
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');

  if v_id is null then
    raise exception 'invalid or expired invitation' using errcode = 'P0001';
  end if;

  return private.accept_invitation_row(v_id);
end $$;

-- ---------------------------------------------------------------------
-- RPC: 自分宛ての招待を ID で受諾する
-- ---------------------------------------------------------------------
create function public.accept_invitation_by_id(p_invitation_id uuid) returns uuid
language sql security definer set search_path = '' as $$
  select private.accept_invitation_row(p_invitation_id);
$$;

-- ---------------------------------------------------------------------
-- RPC: 自分宛ての有効な招待一覧
-- ---------------------------------------------------------------------
create function public.list_my_invitations()
returns table (
  id uuid,
  organization_id uuid,
  organization_name text,
  role public.org_role,
  expires_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.organization_id, o.name, i.role, i.expires_at
  from public.organization_invitations i
  join public.organizations o on o.id = i.organization_id
  join auth.users u on u.id = auth.uid()
  where i.email = lower(u.email)
    and i.accepted_at is null
    and i.expires_at > now()
    and not exists (
      select 1 from public.organization_members m
      where m.organization_id = i.organization_id and m.user_id = auth.uid()
    )
  order by i.created_at;
$$;

-- ---------------------------------------------------------------------
-- RPC: 招待リンクのプレビュー（企業名・権限・期限のみ。メールは返さない）
--   トークンを知っている人だけが見られる。未ログインでも可。
-- ---------------------------------------------------------------------
create function public.get_invitation_preview(p_token text)
returns table (
  organization_name text,
  role public.org_role,
  expires_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select o.name, i.role, i.expires_at
  from public.organization_invitations i
  join public.organizations o on o.id = i.organization_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and i.accepted_at is null
    and i.expires_at > now();
$$;

revoke execute on function
  public.accept_invitation_by_id(uuid),
  public.list_my_invitations(),
  public.get_invitation_preview(text)
  from public, anon, authenticated;

grant execute on function
  public.accept_invitation_by_id(uuid),
  public.list_my_invitations()
  to authenticated;

grant execute on function public.get_invitation_preview(text) to anon, authenticated;
