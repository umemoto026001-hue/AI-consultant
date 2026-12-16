-- =====================================================================
-- Phase 2: 企業情報（プロフィール・目標・資料・本文・ファイル置き場）の分離テスト
--   企業A: a_admin（管理者）, a_member（一般） / 企業B: b_admin（管理者）
-- =====================================================================
begin;
set local search_path = public, extensions;

select plan(47);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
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
grant all on tests.vars to authenticated;
grant execute on all functions in schema tests to anon, authenticated;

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
-- 企業プロフィール
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select lives_ok(
  $$insert into public.company_profiles (organization_id, mission, things_to_avoid)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '学びを一本の道に', '無理な拡大')$$,
  '一般メンバーも自社のプロフィールを登録できる');
select is((select updated_by from public.company_profiles), '22222222-2222-2222-2222-222222222222'::uuid,
  '最終更新者は自動で記録される');
select throws_ok(
  $$update public.company_profiles set updated_by = null$$,
  '42501', null, '最終更新者は書き換えられない');
-- アプリの保存処理と同じ「organization_id を含めない更新」が通ること
select is(tests.affected($$update public.company_profiles
    set mission = '更新後', founded_on = '2020-04-01'
    where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$$), 1,
  '一般メンバーは自社のプロフィールを更新できる（アプリの保存処理と同じ形）');
select throws_ok(
  $$update public.company_profiles set organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$,
  '42501', null, 'プロフィールの所属企業は書き換えられない');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select is((select count(*)::int from public.company_profiles), 0,
  '[分離] 他社のプロフィールは見えない');
select is(tests.affected($$update public.company_profiles set mission = 'hacked'$$), 0,
  '[分離] 他社のプロフィールを変更できない');
select throws_ok(
  $$insert into public.company_profiles (organization_id, mission)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'hacked')$$,
  '42501', null, '[分離] 他社のプロフィールを作成できない');

-- =====================================================================
-- 経営目標
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select lives_ok(
  $$insert into public.goals (organization_id, title, category, horizon, target_value, unit)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '年間売上3,000万円', 'revenue', '1y', 30000000, '円')$$,
  '一般メンバーも目標を登録できる');
select throws_ok(
  $$update public.goals set created_by = null$$,
  '42501', null, '目標の作成者は書き換えられない');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select is((select count(*)::int from public.goals), 0, '[分離] 他社の目標は見えない');
select throws_ok(
  $$insert into public.goals (organization_id, title)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'hacked')$$,
  '42501', null, '[分離] 他社に目標を登録できない');
select is(tests.affected($$delete from public.goals$$), 0, '[分離] 他社の目標を削除できない');

-- =====================================================================
-- 資料の登録
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
insert into tests.vars
select 'doc', id::text from public.create_document(
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '事業計画書', 'plan.pdf', 'application/pdf', 1000);
insert into tests.vars select 'path1', storage_path from public.company_documents;
select is(
  (select storage_path from public.company_documents),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/' || (select val from tests.vars where key = 'doc') || '/v1.pdf',
  '資料の保存先は「企業ID/資料ID/v1.拡張子」になる');
select throws_ok(
  $$select public.create_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x', 'x.exe', 'application/x-msdownload', 10)$$,
  'P0001', 'unsupported file type', '対応していない形式は登録できない');
select throws_ok(
  $$select public.create_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x', 'x.pdf', 'application/pdf', 10485761)$$,
  'P0001', 'file too large', '10MB を超えるファイルは登録できない');
select throws_ok(
  $$insert into public.company_documents (organization_id, title, original_filename, mime_type, size_bytes, storage_path)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x', 'x.pdf', 'application/pdf', 1, 'x')$$,
  '42501', null, '資料表に直接登録できない（関数経由のみ）');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select throws_ok(
  $$select public.create_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x', 'x.pdf', 'application/pdf', 10)$$,
  '42501', null, '[分離] 他社に資料を登録できない');
select is((select count(*)::int from public.company_documents), 0, '[分離] 他社の資料は見えない');

-- =====================================================================
-- ファイル置き場（Storage）
-- =====================================================================
select throws_ok(
  format($$insert into storage.objects (bucket_id, name) values ('company-documents', %L)$$,
         (select val from tests.vars where key = 'path1')),
  '42501', null, '[分離] 他社の資料の保存先にファイルを置けない');

select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('company-documents', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/free/virus.pdf')$$,
  '42501', null, '登録されていないパスにはファイルを置けない');
select lives_ok(
  format($$insert into storage.objects (bucket_id, name) values ('company-documents', %L)$$,
         (select val from tests.vars where key = 'path1')),
  '登録した資料の保存先にはファイルを置ける');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select is((select count(*)::int from storage.objects), 0, '[分離] 他社のファイルは見えない');
select is(tests.affected($$delete from storage.objects$$), 0, '[分離] 他社のファイルを削除できない');

-- =====================================================================
-- 読み取り処理（状態の変更は関数経由のみ・版の確認）
-- =====================================================================
select throws_ok(
  format('select public.begin_document_processing(%L, 1)', (select val from tests.vars where key = 'doc')),
  'P0002', 'document not found', '[分離] 他社の資料の読み取りを開始できない');

select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
select is(
  public.begin_document_processing((select val::uuid from tests.vars where key = 'doc'), 1),
  (select val from tests.vars where key = 'path1'),
  '読み取りを開始すると、読み取るファイルのパスが返る');
select throws_ok(
  format('select public.begin_document_processing(%L, 1)', (select val from tests.vars where key = 'doc')),
  'P0001', 'document is not waiting for processing', '読み取り中の資料は二重に開始できない');
select throws_ok(
  format($$select public.complete_document_processing(%L, 2, array['x'])$$, (select val from tests.vars where key = 'doc')),
  'P0001', 'document version changed', '版が違う本文は保存できない');
select lives_ok(
  format($$select public.complete_document_processing(%L, 1, array['今期の売上計画は3,000万円。', 'SNS運用で問い合わせを増やす。売上にも貢献する。'])$$,
         (select val from tests.vars where key = 'doc')),
  '本文を保存できる');
select results_eq(
  $$select status::text, chunk_count, char_count from public.company_documents$$,
  $$values ('ready'::text, 2, 41)$$,
  '保存後は「検索可能」になり、断片数・文字数が記録される');
select throws_ok(
  format($$insert into public.document_chunks (organization_id, document_id, chunk_index, content)
           values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', %L, 9, '捏造')$$,
         (select val from tests.vars where key = 'doc')),
  '42501', null, '本文の表に直接書き込めない');

-- =====================================================================
-- 検索
-- =====================================================================
select is((select count(*)::int from public.search_document_chunks('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '売上')), 2,
  'キーワードを含む断片が見つかる');
select is((select count(*)::int from public.search_document_chunks('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '売上　SNS')), 1,
  '複数のキーワード（全角空白区切り）はすべて含む断片だけ見つかる');
select is((select count(*)::int from public.search_document_chunks('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '%')), 0,
  '記号「%」は「何にでも一致」として扱われない');

select tests.login('33333333-3333-3333-3333-333333333333');  -- b_admin
select is((select count(*)::int from public.document_chunks), 0, '[分離] 他社の本文は見えない');
select is((select count(*)::int from public.search_document_chunks('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '売上')), 0,
  '[分離] 他社の企業IDを指定して検索しても何も見つからない');

-- =====================================================================
-- 差し替え（古い版の本文とファイルを残さない）
-- =====================================================================
select tests.login('22222222-2222-2222-2222-222222222222');  -- a_member
insert into tests.vars
select 'path2', storage_path from public.start_document_replace(
  (select val::uuid from tests.vars where key = 'doc'), 'plan-v2.docx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 2000);
select results_eq(
  $$select version, status::text, (select count(*)::int from public.document_chunks) from public.company_documents$$,
  $$values (2, 'uploaded'::text, 0)$$,
  '差し替えると版が上がり、古い版の本文は削除される');
select is((select val from tests.vars where key = 'path2'),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/' || (select val from tests.vars where key = 'doc') || '/v2.docx',
  '新しい版は別のパスに保存される');
select is(tests.affected(format($$delete from storage.objects where name = %L$$, (select val from tests.vars where key = 'path1'))), 1,
  '一般メンバーでも、使われなくなった古い版のファイルは削除できる');
select lives_ok(
  format($$insert into storage.objects (bucket_id, name) values ('company-documents', %L)$$,
         (select val from tests.vars where key = 'path2')),
  '新しい版のファイルを置ける');
select is(tests.affected(format($$delete from storage.objects where name = %L$$, (select val from tests.vars where key = 'path2'))), 0,
  '一般メンバーは、使用中のファイルを削除できない');

select ok(public.begin_document_processing((select val::uuid from tests.vars where key = 'doc'), 2) is not null,
  '新しい版の読み取りを開始できる');
select lives_ok(
  format($$select public.fail_document_processing(%L, 2, '文字を読み取れませんでした')$$, (select val from tests.vars where key = 'doc')),
  '読み取り失敗を記録できる');
select results_eq(
  $$select status::text, error_message from public.company_documents$$,
  $$values ('failed'::text, '文字を読み取れませんでした'::text)$$,
  '失敗の理由が記録される');

-- =====================================================================
-- 削除（企業管理者のみ）
-- =====================================================================
select is(tests.affected($$delete from public.company_documents$$), 0,
  '一般メンバーは資料を削除できない');

select tests.login('11111111-1111-1111-1111-111111111111');  -- a_admin
select is(tests.affected($$delete from public.company_documents$$), 1,
  '企業管理者は資料を削除できる');

-- =====================================================================
-- 本文は必ず「同じ企業の資料」に属する（DB の構造で保証）
-- =====================================================================
select tests.logout();
insert into public.company_documents (id, organization_id, title, original_filename, mime_type, size_bytes, storage_path)
values ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 't', 't.txt', 'text/plain', 1, 'p');
select throws_ok(
  $$insert into public.document_chunks (organization_id, document_id, chunk_index, content)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 0, 'x')$$,
  '23503', null, '企業Aの資料に企業Bの本文を紐づけることはできない');

select * from finish();
rollback;
