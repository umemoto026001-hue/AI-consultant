-- =====================================================================
-- 企業間データ分離テスト（Phase 1）
--   設計書 docs/01-phase1-design.md「5-3. Phase 1 の分離テスト項目」に対応。
--   テストは全体をトランザクション内で行い、最後に rollback する。
--
-- 登場人物（すべて架空）:
--   企業A: a_admin（管理者）, a_member（一般メンバー）
--   企業B: b_admin（管理者）
--   outsider: どの企業にも所属していないユーザー（後で企業Aに招待される）
-- =====================================================================
begin;
set local search_path = public, extensions;

select plan(50);

-- ---------------------------------------------------------------------
-- テスト用の補助関数
-- ---------------------------------------------------------------------
create schema tests;
grant usage on schema tests to anon, authenticated;

-- 指定ユーザーとしてログインした状態にする
create function tests.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- 未ログイン（anon）状態にする
create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

-- テスト管理者（postgres）に戻る
create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- 更新・削除で実際に変更された行数を返す（RLS で弾かれると 0）
create function tests.affected(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

create table tests.vars (key text primary key, val text);
grant all on tests.vars to authenticated;
grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------
-- テストデータ
-- ---------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a-admin@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'a-member@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'b-admin@example.com'),
  ('44444444-4444-4444-4444-444444444444', 'outsider@example.com');

insert into public.organizations (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '企業A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '企業B');

insert into public.organization_members (organization_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 'member'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '33333333-3333-3333-3333-333333333333', 'admin');

select is((select count(*)::int from public.profiles), 4,
  '登録時にプロフィールが自動作成される');

-- =====================================================================
-- 1. 他社データを読めない
-- =====================================================================
select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin

select is((select count(*)::int from public.organizations), 1,
  '[分離1] 企業Aの管理者には企業Aだけが見える');
select is((select count(*)::int from public.organizations
           where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0,
  '[分離1/7] 企業BのIDを直接指定しても0件');
select is((select count(*)::int from public.organization_members
           where organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0,
  '[分離1] 企業Bのメンバー一覧は0件');
select is((select count(*)::int from public.profiles), 2,
  '[分離1] プロフィールは自分と同じ企業のメンバー分だけ見える');
select is((select count(*)::int from public.profiles
           where id = '33333333-3333-3333-3333-333333333333'), 0,
  '[分離1] 他社ユーザーのプロフィールは見えない');

-- =====================================================================
-- 2. 他社データを変更できない
-- =====================================================================
select is(tests.affected($$update public.organizations set name = 'hacked'
          where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$), 0,
  '[分離2] 企業Bの名前を変更できない');
select is(tests.affected($$delete from public.organization_members
          where organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$), 0,
  '[分離2] 企業Bのメンバーを削除できない');
select is(tests.affected($$update public.organization_members set role = 'member'
          where organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$), 0,
  '[分離2] 企業Bのメンバー権限を変更できない');
select is(tests.affected($$update public.profiles set display_name = 'hacked'
          where id = '33333333-3333-3333-3333-333333333333'$$), 0,
  '[分離2] 他人のプロフィールを変更できない');

-- =====================================================================
-- 3. 他社に自分を追加できない
-- =====================================================================
select throws_ok(
  $$insert into public.organization_members (organization_id, user_id, role)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 'admin')$$,
  '42501', null,
  '[分離3] メンバー表に直接追加できない（他社に自分を追加できない）');
select throws_ok(
  $$select public.create_invitation('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'a-admin@example.com')$$,
  '42501', null,
  '[分離3] 他社の招待を作成できない');
select throws_ok(
  $$insert into public.organizations (name) values ('直接作成')$$,
  '42501', null,
  '企業表に直接 insert できない（RPC 経由のみ）');

-- 列の書き換え制限
select throws_ok(
  $$update public.organization_members set organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    where user_id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null,
  '所属企業の列は書き換えられない');
select throws_ok(
  $$update public.organizations set created_by = null
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$$,
  '42501', null,
  '企業の作成者の列は書き換えられない');

-- 自社の名前は管理者なら変更できる
select is(tests.affected($$update public.organizations set name = '企業A（更新）'
          where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$$), 1,
  '管理者は自社の名前を変更できる');

-- =====================================================================
-- 4. 一般メンバーは管理操作ができない
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member

select is((select count(*)::int from public.organization_members), 2,
  '一般メンバーは自社のメンバー一覧を見られる');
select is(tests.affected($$update public.organizations set name = 'x'
          where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$$), 0,
  '[分離4] 一般メンバーは企業名を変更できない');
select is(tests.affected($$update public.organization_members set role = 'admin'
          where user_id = '22222222-2222-2222-2222-222222222222'$$), 0,
  '[分離4] 一般メンバーは自分を管理者に昇格できない');
select is(tests.affected($$delete from public.organization_members
          where user_id = '11111111-1111-1111-1111-111111111111'$$), 0,
  '[分離4] 一般メンバーは他のメンバーを削除できない');
select throws_ok(
  $$select public.create_invitation('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x@example.com')$$,
  '42501', null,
  '[分離4] 一般メンバーは招待を作成できない');

-- =====================================================================
-- 5. 最後の管理者を削除・降格できない
-- =====================================================================
select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin

select throws_ok(
  $$update public.organization_members set role = 'member'
    where user_id = '11111111-1111-1111-1111-111111111111'$$,
  'P0001', 'organization must keep at least one admin',
  '[分離5] 最後の管理者は降格できない');
select throws_ok(
  $$delete from public.organization_members
    where user_id = '11111111-1111-1111-1111-111111111111'$$,
  'P0001', 'organization must keep at least one admin',
  '[分離5] 最後の管理者は削除・脱退できない');

-- =====================================================================
-- 6. 未ログインでは何も見えない・できない
-- =====================================================================
select tests.login_anon();

select throws_ok($$select count(*) from public.organizations$$, '42501', null,
  '[分離6] 未ログインでは企業表を読めない');
select throws_ok($$select count(*) from public.organization_members$$, '42501', null,
  '[分離6] 未ログインではメンバー表を読めない');
select throws_ok($$select public.create_organization('匿名企業')$$, '42501', null,
  '[分離6] 未ログインでは企業を作成できない');

-- =====================================================================
-- 8. 招待（作成・閲覧範囲・受諾）
-- =====================================================================
select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin

insert into tests.vars (key, val)
select 'invite_outsider',
       public.create_invitation('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Outsider@Example.com ');

select is((select count(*)::int from public.organization_invitations), 1,
  '管理者は自社の招待を見られる');
select is((select email from public.organization_invitations), 'outsider@example.com',
  '招待メールアドレスは小文字・前後空白なしで保存される');
select isnt((select token_hash from public.organization_invitations),
            (select val from tests.vars where key = 'invite_outsider'),
  '招待トークンそのものは保存されない（ハッシュのみ）');
select throws_ok(
  $$select public.create_invitation('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a-member@example.com')$$,
  'P0001', 'user is already a member',
  '既存メンバーは招待できない');

select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select is((select count(*)::int from public.organization_invitations), 0,
  '一般メンバーには招待一覧が見えない');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select is((select count(*)::int from public.organization_invitations), 0,
  '他社の管理者には招待一覧が見えない');
select throws_ok(
  format('select public.accept_invitation(%L)', (select val from tests.vars where key = 'invite_outsider')),
  'P0001', 'invalid or expired invitation',
  '[分離8] 他人宛ての招待は受諾できない');

select tests.login('44444444-4444-4444-4444-444444444444');  -- outsider
select is((select count(*)::int from public.organizations), 0,
  '所属前の outsider には企業が見えない');
select is(
  public.accept_invitation((select val from tests.vars where key = 'invite_outsider')),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  '本人宛ての招待を受諾できる');
select results_eq(
  $$select id from public.organizations$$,
  $$values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid)$$,
  '受諾後は企業Aだけが見える（企業Bは見えない）');
select throws_ok(
  format('select public.accept_invitation(%L)', (select val from tests.vars where key = 'invite_outsider')),
  'P0001', 'invalid or expired invitation',
  '[分離8] 使用済みの招待は再利用できない');

-- 期限切れの招待
select tests.logout();
insert into public.organization_invitations (organization_id, email, role, token_hash, expires_at)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b-admin@example.com', 'admin',
        encode(extensions.digest('expired-token', 'sha256'), 'hex'), now() - interval '1 minute');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select throws_ok($$select public.accept_invitation('expired-token')$$,
  'P0001', 'invalid or expired invitation',
  '[分離8] 期限切れの招待は受諾できない');
select throws_ok($$select public.accept_invitation('no-such-token')$$,
  'P0001', 'invalid or expired invitation',
  '存在しない招待は受諾できない');

-- =====================================================================
-- 企業作成（RPC）
-- =====================================================================
insert into tests.vars (key, val)
select 'org_c', public.create_organization('  企業C  ')::text;

select is((select count(*)::int from public.organizations), 2,
  '企業を作成すると、作成者には自社2社が見える');
select is(
  (select role::text from public.organization_members
   where organization_id = (select val::uuid from tests.vars where key = 'org_c')
     and user_id = '33333333-3333-3333-3333-333333333333'),
  'admin',
  '企業の作成者は管理者として登録される');
select is((select name from public.organizations
           where id = (select val::uuid from tests.vars where key = 'org_c')),
  '企業C', '企業名の前後の空白は取り除かれる');

-- =====================================================================
-- 管理者が2人いれば降格できる・一般メンバーは自分で脱退できる
-- =====================================================================
select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin
select is(tests.affected($$update public.organization_members set role = 'admin'
          where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
            and user_id = '22222222-2222-2222-2222-222222222222'$$), 1,
  '管理者は一般メンバーを管理者に昇格できる');
select is(tests.affected($$update public.organization_members set role = 'member'
          where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
            and user_id = '11111111-1111-1111-1111-111111111111'$$), 1,
  '他に管理者がいれば自分を降格できる');

select tests.login('44444444-4444-4444-4444-444444444444');  -- outsider
select is(tests.affected($$delete from public.organization_members
          where user_id = '44444444-4444-4444-4444-444444444444'$$), 1,
  '一般メンバーは自分で脱退できる');

-- =====================================================================
-- 新規登録の制限（Auth Hook）
-- =====================================================================
select tests.logout();
insert into public.signup_allowed_emails (email) values ('founder@example.com');
select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select ok(public.create_invitation('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'invited@example.com') is not null,
  '企業Bの管理者は招待を作成できる');
select tests.logout();

select ok(public.hook_before_user_created('{"user":{"email":"stranger@example.com"}}') ? 'error',
  '招待も許可もないメールは登録を拒否される');
select is(public.hook_before_user_created('{"user":{"email":"Founder@Example.com"}}'), '{}'::jsonb,
  '許可リストのメールは登録できる');
select is(public.hook_before_user_created('{"user":{"email":"invited@example.com"}}'), '{}'::jsonb,
  '有効な招待があるメールは登録できる');

-- =====================================================================
-- 企業の削除は関連データごと消える（最後の管理者チェックに引っかからない）
-- =====================================================================
select lives_ok($$delete from public.organizations where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$,
  '企業を削除するとメンバー・招待もまとめて削除される');

select * from finish();
rollback;
