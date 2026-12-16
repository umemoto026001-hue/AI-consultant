-- =====================================================================
-- Phase 3: AI経営相談の分離テスト
--   企業A: a_admin（管理者）, a_member（一般） / 企業B: b_admin（管理者）
--   相談の履歴は「本人だけ」が見られること、上限が守られることを確認する。
-- =====================================================================
begin;
set local search_path = public, extensions;

select plan(33);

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
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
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
grant all on tests.vars to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

create function tests.v(p_key text) returns uuid language sql as $$
  select val::uuid from tests.vars where key = p_key
$$;
grant execute on function tests.v(text) to anon, authenticated;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a-admin@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'a-member@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'b-admin@example.com');

insert into public.organizations (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '企業A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '企業B');

insert into public.organization_members (organization_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 'member'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '33333333-3333-3333-3333-333333333333', 'admin');

-- =====================================================================
-- 相談の作成
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select lives_ok(
  $$insert into tests.vars values ('conv',
      public.create_conversation('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '  採用の相談  ')::text)$$,
  '一般メンバーは自社で相談を始められる');
select is((select title from public.conversations), '採用の相談', '題名の前後の空白は取り除かれる');
select is((select user_id from public.conversations), '22222222-2222-2222-2222-222222222222'::uuid,
  '相談の持ち主は自分になる');
select throws_ok(
  $$select public.create_conversation('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'x')$$,
  '42501', null, '[分離] 他社で相談を始めることはできない');
select throws_ok(
  $$insert into public.conversations (organization_id, user_id, title)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 'x')$$,
  '42501', null, '表に直接は書き込めない（関数経由のみ）');

-- =====================================================================
-- 質問と回答
-- =====================================================================
select lives_ok(
  $$insert into tests.vars values ('q1',
      public.add_user_message(tests.v('conv'), '来年の採用人数はどう考えるべき？')::text)$$,
  '質問を追加できる');
select throws_ok(
  $$select public.add_user_message(tests.v('conv'), '続けて送信')$$,
  'P0001', 'previous message pending', '回答待ちの間は次の質問を送れない（二重送信防止）');
select throws_ok(
  $$select public.add_user_message(tests.v('conv'), '   ')$$,
  '22023', 'invalid message', '空の質問は送れない');
select throws_ok(
  $$insert into public.conversation_messages (conversation_id, organization_id, role, content)
    values (tests.v('conv'), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'assistant', '偽の回答')$$,
  '42501', null, '発言を表に直接書き込めない');

select lives_ok(
  $$select public.add_assistant_message(tests.v('q1'), '方針に沿うと…', 'ok',
      '[{"documentId":"x","title":"事業計画","chunkIndex":0}]'::jsonb,
      'claude-opus-5-5', 1200, 300)$$,
  'AI の回答を記録できる');
select throws_ok(
  $$select public.add_assistant_message(tests.v('q1'), '二つ目', 'ok', '[]', null, null, null)$$,
  'P0001', 'already answered', '1つの質問に回答は1つだけ');
select throws_ok(
  $$select public.add_assistant_message(tests.v('q1'), 'x', 'ok', '{"a":1}', null, null, null)$$,
  'P0001', 'already answered', '回答済みの質問には何も追加できない');
select is((select count(*)::int from public.conversation_messages), 2, '本人には質問と回答が見える');
select lives_ok(
  $$select public.add_user_message(tests.v('conv'), '人件費の上限は？')$$,
  '回答が付けば次の質問を送れる');

-- =====================================================================
-- [分離] 同じ企業の別メンバー・他社・未ログイン
-- =====================================================================
select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin（同じ企業の管理者）
select is((select count(*)::int from public.conversations), 0,
  '[本人のみ] 同じ企業の管理者でも他人の相談は見えない');
select is((select count(*)::int from public.conversation_messages), 0,
  '[本人のみ] 同じ企業の管理者でも他人の発言は見えない');
select throws_ok(
  $$select public.add_user_message(tests.v('conv'), '横から質問')$$,
  'P0002', 'conversation not found', '[本人のみ] 他人の相談に質問を追加できない');
select throws_ok(
  $$select public.add_assistant_message(tests.v('q1'), '横から回答', 'ok', '[]', null, null, null)$$,
  'P0002', 'message not found', '[本人のみ] 他人の質問に回答を書き込めない');
select is(tests.affected($$update public.conversations set title = 'hacked'$$), 0,
  '[本人のみ] 他人の相談の題名を変えられない');
select is(tests.affected($$delete from public.conversations$$), 0,
  '[本人のみ] 他人の相談を削除できない');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin（他社）
select is((select count(*)::int from public.conversations), 0, '[分離] 他社の相談は見えない');
select is((select count(*)::int from public.conversation_messages), 0, '[分離] 他社の発言は見えない');
select throws_ok(
  $$select public.add_user_message(tests.v('conv'), '他社から')$$,
  'P0002', 'conversation not found', '[分離] 他社の相談に質問を追加できない');
select throws_ok(
  $$select * from public.get_ai_usage('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')$$,
  '42501', null, '[分離] 他社の利用状況は見られない');

select tests.login_anon();
select throws_ok(
  $$select public.create_conversation('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x')$$,
  '42501', null, '未ログインでは相談を始められない');

-- =====================================================================
-- 月の上限・利用状況
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select results_eq(
  $$select used, monthly_limit from public.get_ai_usage('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')$$,
  $$values (2, 300)$$,
  '今月の利用回数と上限が分かる');
select throws_ok(
  $$update public.organizations set ai_monthly_limit = 100000$$,
  '42501', null, '利用者は上限を変更できない');

-- 上限を2回にして、次の相談で止まることを確かめる（運営側の操作を想定）
select tests.logout();
update public.organizations set ai_monthly_limit = 2 where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin
insert into tests.vars values ('conv2',
  public.create_conversation('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '別の相談')::text);
select throws_ok(
  $$select public.add_user_message(tests.v('conv2'), '質問')$$,
  'P0001', 'monthly ai limit reached', '上限に達すると企業全体で質問できなくなる');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
insert into tests.vars values ('conv3',
  public.create_conversation('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '他社の相談')::text);
select lives_ok(
  $$select public.add_user_message(tests.v('conv3'), '質問')$$,
  '[分離] 他社の利用回数は自社の上限に影響しない');

-- =====================================================================
-- 本人の操作・メンバーから外れた場合
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select is(tests.affected($$update public.conversations set title = '採用計画' where id = tests.v('conv')$$), 1,
  '本人は題名を変更できる');
select throws_ok(
  $$update public.conversations set user_id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null, '相談の持ち主は書き換えられない');

select tests.logout();
delete from public.organization_members
  where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    and user_id = '22222222-2222-2222-2222-222222222222';
select tests.login('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.conversations), 0,
  'メンバーから外れると、自分の過去の相談も見られなくなる');

select tests.login('11111111-1111-1111-1111-111111111111');
select is(tests.affected($$delete from public.conversations where id = tests.v('conv2')$$), 1,
  '本人は自分の相談を削除できる');

select * from finish();
rollback;
