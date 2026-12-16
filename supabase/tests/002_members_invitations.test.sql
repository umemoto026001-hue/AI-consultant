-- =====================================================================
-- メンバー招待・管理の追加機能のテスト（Phase 1 ステップ5）
--   profiles.email / get_invitation_preview / list_my_invitations /
--   accept_invitation_by_id
-- =====================================================================
begin;
set local search_path = public, extensions;

select plan(17);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function tests.affected(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

create table tests.vars (key text primary key, val text);
grant all on tests.vars to authenticated, anon;
grant execute on all functions in schema tests to anon, authenticated;

-- 企業A: a_admin / 企業B: b_admin / newbie: 未所属（企業Aと企業Bから招待される）
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'A-Admin@Example.com'),
  ('33333333-3333-3333-3333-333333333333', 'b-admin@example.com'),
  ('55555555-5555-5555-5555-555555555555', 'newbie@example.com');

insert into public.organizations (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '企業A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '企業B');

insert into public.organization_members (organization_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '33333333-3333-3333-3333-333333333333', 'admin');

-- ---------------------------------------------------------------------
-- profiles.email
-- ---------------------------------------------------------------------
select is((select email from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'a-admin@example.com', '登録時にメールアドレスが小文字でプロフィールに写される');

update auth.users set email = 'a-admin2@example.com'
where id = '11111111-1111-1111-1111-111111111111';
select is((select email from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'a-admin2@example.com', 'メールアドレスの変更がプロフィールに反映される');

select tests.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$update public.profiles set email = 'spoof@example.com'
    where id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null, '本人でもプロフィールのメールアドレスは書き換えられない');

-- ---------------------------------------------------------------------
-- 招待の作成（企業A・企業B → newbie）
-- ---------------------------------------------------------------------
insert into tests.vars
select 'token_a', public.create_invitation('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'newbie@example.com', 'member');

select tests.login('33333333-3333-3333-3333-333333333333');
insert into tests.vars
select 'token_b', public.create_invitation('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'newbie@example.com', 'admin');

-- ---------------------------------------------------------------------
-- 招待リンクのプレビュー
-- ---------------------------------------------------------------------
select tests.login_anon();
select results_eq(
  format('select organization_name, role::text from public.get_invitation_preview(%L)',
         (select val from tests.vars where key = 'token_a')),
  $$values ('企業A'::text, 'member'::text)$$,
  '未ログインでも、招待リンクから企業名と権限を確認できる');
select is_empty(
  $$select * from public.get_invitation_preview('wrong-token')$$,
  '間違ったトークンでは何も返らない');
select throws_ok($$select * from public.list_my_invitations()$$, '42501', null,
  '未ログインでは招待一覧を取得できない');

-- ---------------------------------------------------------------------
-- 自分宛ての招待一覧
-- ---------------------------------------------------------------------
select tests.login('55555555-5555-5555-5555-555555555555');  -- newbie
select results_eq(
  $$select organization_name from public.list_my_invitations() order by organization_name$$,
  $$values ('企業A'::text), ('企業B'::text)$$,
  '自分宛ての招待が一覧に出る');

select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin
select is_empty($$select * from public.list_my_invitations()$$,
  '他人宛ての招待は一覧に出ない');

-- ---------------------------------------------------------------------
-- ID による受諾
-- ---------------------------------------------------------------------
select tests.logout();
insert into tests.vars
select 'inv_a', id::text from public.organization_invitations
where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
insert into tests.vars
select 'inv_b', id::text from public.organization_invitations
where organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin
select throws_ok(
  format('select public.accept_invitation_by_id(%L)', (select val from tests.vars where key = 'inv_b')),
  'P0001', 'invalid or expired invitation',
  '他人宛ての招待は ID を知っていても受諾できない');

select tests.login('55555555-5555-5555-5555-555555555555');  -- newbie
select is(
  public.accept_invitation_by_id((select val::uuid from tests.vars where key = 'inv_a')),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  '自分宛ての招待を ID で受諾できる');
select results_eq(
  $$select organization_name from public.list_my_invitations()$$,
  $$values ('企業B'::text)$$,
  '受諾した招待は一覧から消える');
select is((select count(*)::int from public.organizations), 1,
  '受諾した企業だけが見える');

-- トークンでの受諾（企業B、管理者として招待）も引き続き動く
select is(
  public.accept_invitation((select val from tests.vars where key = 'token_b')),
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
  'トークンでの受諾も引き続き使える');
select is(
  (select role::text from public.organization_members
   where organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
     and user_id = '55555555-5555-5555-5555-555555555555'),
  'admin', '招待時の権限で登録される');

select tests.login_anon();
select is_empty(
  format('select * from public.get_invitation_preview(%L)', (select val from tests.vars where key = 'token_a')),
  '使用済みの招待リンクはプレビューできない');

-- ---------------------------------------------------------------------
-- 同じ企業のメンバー同士はメールアドレスが見える・他社は見えない
-- ---------------------------------------------------------------------
select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin（企業Aのみ）
select results_eq(
  $$select email from public.profiles order by email$$,
  $$values ('a-admin2@example.com'::text), ('newbie@example.com'::text)$$,
  '同じ企業のメンバーのメールアドレスだけが見える（企業Bの管理者は見えない）');

select throws_ok(
  $$select private.accept_invitation_row('00000000-0000-0000-0000-000000000000')$$,
  '42501', null, '内部用の関数は直接呼び出せない');

select * from finish();
rollback;
