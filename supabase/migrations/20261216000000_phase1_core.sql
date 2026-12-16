-- =====================================================================
-- Phase 1: 企業（テナント）・メンバー・招待・プロフィール
--
-- 企業間データ分離の土台となるマイグレーション。
-- 設計: docs/01-phase1-design.md
--
-- 原則:
--   * 企業に属するデータは organization_id を持ち、RLS で
--     public.is_org_member(organization_id) の行しか見えない。
--   * 重要な書き込み（企業作成・招待・招待受諾）は、検証込みの
--     関数（RPC）経由でのみ行う。表への直接 insert は許可しない。
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 型
-- ---------------------------------------------------------------------
create type public.org_role as enum ('admin', 'member');

-- ---------------------------------------------------------------------
-- 共通: updated_at の自動更新
-- ---------------------------------------------------------------------
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- profiles: ユーザーの表示情報（ログイン情報は auth.users が持つ）
-- ---------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 100),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ユーザー登録時にプロフィールを自動作成
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(new.raw_user_meta_data ->> 'display_name', 100), ''));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- organizations: 企業（テナント）
-- ---------------------------------------------------------------------
create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 100),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- organization_members: 企業とユーザーの所属・権限
-- ---------------------------------------------------------------------
create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            public.org_role not null default 'member',
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index organization_members_user_id_idx on public.organization_members (user_id);

-- ---------------------------------------------------------------------
-- organization_invitations: 招待（招待リンク方式）
--   トークン本体は保存せず、SHA-256 ハッシュのみ保存する。
-- ---------------------------------------------------------------------
create table public.organization_invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email           text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role            public.org_role not null default 'member',
  token_hash      text not null unique,
  invited_by      uuid references auth.users (id) on delete set null,
  expires_at      timestamptz not null default (now() + interval '7 days'),
  accepted_at     timestamptz,
  accepted_by     uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now()
);

create index organization_invitations_org_idx on public.organization_invitations (organization_id);
create index organization_invitations_email_idx on public.organization_invitations (email)
  where accepted_at is null;

-- ---------------------------------------------------------------------
-- signup_allowed_emails: 招待なしで新規登録できるメールアドレス
--   （実証実験中は新規登録を制限するため。運営者が SQL で登録する）
--   RLS を有効にしてポリシーを作らない = アプリからは一切読めない。
-- ---------------------------------------------------------------------
create table public.signup_allowed_emails (
  email      text primary key check (email = lower(btrim(email))),
  note       text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 判定関数（RLS から使う）
--   security definer にするのは、organization_members の RLS が
--   自分自身を参照して無限ループになるのを避けるため。
-- ---------------------------------------------------------------------
create function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
  );
$$;

create function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.role = 'admin'
  );
$$;

-- 自分と同じ企業に所属しているユーザーか（プロフィール閲覧用）
create function public.shares_org_with(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_members mine
    join public.organization_members theirs
      on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = p_user
  );
$$;

-- ---------------------------------------------------------------------
-- 最後の管理者を削除・降格させない
-- ---------------------------------------------------------------------
create function public.ensure_org_keeps_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role <> 'admin' then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.role = 'admin' then
    return null;
  end if;

  -- 企業ごと削除された場合（カスケード）はチェック不要。
  -- 企業行をロックして、管理者2人が同時に互いを降格する競合を防ぐ。
  perform 1 from public.organizations o where o.id = old.organization_id for update;
  if not found then
    return null;
  end if;

  if not exists (
    select 1 from public.organization_members m
    where m.organization_id = old.organization_id
      and m.role = 'admin'
  ) then
    raise exception 'organization must keep at least one admin'
      using errcode = 'P0001';
  end if;
  return null;
end $$;

create trigger organization_members_keep_admin
  after update of role or delete on public.organization_members
  for each row execute function public.ensure_org_keeps_admin();

-- ---------------------------------------------------------------------
-- RPC: 企業作成（作成者を管理者として同時登録）
-- ---------------------------------------------------------------------
create function public.create_organization(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  insert into public.organizations (name, created_by)
  values (btrim(p_name), v_uid)
  returning id into v_org;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_org, v_uid, 'admin');

  return v_org;
end $$;

-- ---------------------------------------------------------------------
-- RPC: 招待の作成（管理者のみ）。招待トークンを返す（ここでしか見られない）
-- ---------------------------------------------------------------------
create function public.create_invitation(
  p_org   uuid,
  p_email text,
  p_role  public.org_role default 'member'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_email text := lower(btrim(p_email));
begin
  if not public.is_org_admin(p_org) then
    raise exception 'only organization admins can invite' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.organization_members m
    join auth.users u on u.id = m.user_id
    where m.organization_id = p_org and lower(u.email) = v_email
  ) then
    raise exception 'user is already a member' using errcode = 'P0001';
  end if;

  -- 同じ相手への未使用の招待は取り消して作り直す
  delete from public.organization_invitations
  where organization_id = p_org and email = v_email and accepted_at is null;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.organization_invitations
    (organization_id, email, role, token_hash, invited_by)
  values
    (p_org, v_email, p_role,
     encode(extensions.digest(v_token, 'sha256'), 'hex'), auth.uid());

  return v_token;
end $$;

-- ---------------------------------------------------------------------
-- RPC: 招待の受諾（ログイン中のユーザー本人・招待先メールが一致する場合のみ）
-- ---------------------------------------------------------------------
create function public.accept_invitation(p_token text) returns uuid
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
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;

  if not found
     or v_inv.accepted_at is not null
     or v_inv.expires_at < now()
     or v_inv.email <> v_email then
    -- どの条件で失敗したかは外部に教えない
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

-- ---------------------------------------------------------------------
-- Auth Hook: 新規登録の制限（Before User Created Hook）
--   許可リストにあるメール、または有効な招待があるメールのみ登録可。
--   ※ Supabase ダッシュボードの Authentication > Hooks で有効化が必要。
-- ---------------------------------------------------------------------
create function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(event -> 'user' ->> 'email'));
begin
  if v_email is not null and (
       exists (select 1 from public.signup_allowed_emails a where a.email = v_email)
    or exists (
         select 1 from public.organization_invitations i
         where i.email = v_email and i.accepted_at is null and i.expires_at > now()
       )
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', '現在は招待されたメールアドレスのみ登録できます。'
    )
  );
end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles                 enable row level security;
alter table public.organizations            enable row level security;
alter table public.organization_members     enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.signup_allowed_emails    enable row level security;

-- profiles: 本人と同じ企業のメンバーのみ閲覧、本人のみ更新
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_org_with(id));

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- organizations: メンバーのみ閲覧、管理者のみ更新（作成は RPC のみ）
create policy organizations_select on public.organizations
  for select to authenticated
  using (public.is_org_member(id));

create policy organizations_update on public.organizations
  for update to authenticated
  using (public.is_org_admin(id))
  with check (public.is_org_admin(id));

-- organization_members: 同じ企業のメンバーが閲覧、管理者が権限変更・削除。
-- 本人は自分で脱退できる。追加は RPC（企業作成・招待受諾）のみ。
create policy organization_members_select on public.organization_members
  for select to authenticated
  using (public.is_org_member(organization_id));

create policy organization_members_update on public.organization_members
  for update to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

create policy organization_members_delete on public.organization_members
  for delete to authenticated
  using (public.is_org_admin(organization_id) or user_id = (select auth.uid()));

-- organization_invitations: 管理者のみ閲覧・取り消し（作成・受諾は RPC のみ）
create policy organization_invitations_select on public.organization_invitations
  for select to authenticated
  using (public.is_org_admin(organization_id));

create policy organization_invitations_delete on public.organization_invitations
  for delete to authenticated
  using (public.is_org_admin(organization_id));

-- signup_allowed_emails: ポリシーなし（アプリからはアクセス不可）

-- =====================================================================
-- 権限（GRANT）
--   RLS に加えて、変更できる列そのものを限定する。
-- =====================================================================
revoke all on public.profiles, public.organizations, public.organization_members,
              public.organization_invitations, public.signup_allowed_emails
  from anon, authenticated;

grant select on public.profiles, public.organizations, public.organization_members,
                public.organization_invitations
  to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant update (name) on public.organizations to authenticated;
grant update (role) on public.organization_members to authenticated;
grant delete on public.organization_members, public.organization_invitations to authenticated;

-- 関数: 既定の PUBLIC 実行権限を外し、必要なロールにだけ付与
revoke execute on function
  public.create_organization(text),
  public.create_invitation(uuid, text, public.org_role),
  public.accept_invitation(text),
  public.hook_before_user_created(jsonb),
  public.handle_new_user(),
  public.ensure_org_keeps_admin(),
  public.set_updated_at()
  from public, anon, authenticated;

grant execute on function
  public.create_organization(text),
  public.create_invitation(uuid, text, public.org_role),
  public.accept_invitation(text)
  to authenticated;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
