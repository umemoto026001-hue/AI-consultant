# Phase 1 詳細設計（開発基盤）v0.1

作成日：2026年12月16日
対象：要件定義書 v0.1（[00-requirements-v0.1.md](./00-requirements-v0.1.md)）の「15. 開発開始時の最初のタスク」

> 2026-12-16：「8. 決めていただきたいこと」はすべて推奨案で確定しました。
> ステップ1（プロジェクト作成）とステップ2（DB・RLS・分離テスト）を実装済みです。

---

## 1. 開発環境の確認結果

### 1-1. 重要：この作業は「クラウド上の Linux 環境」で行われています

今回の Claude Code セッションは、お使いの Windows PC ではなく、**クラウド上の一時的な Linux コンテナ**で動いています。
そのため、Windows PC の状態は直接確認できませんでした。

この方式でも開発は進められます（コードはクラウドで書き、GitHub に保存されます）。
ただし、画面を自分の PC で動かして確認したい場合は、Windows 側にもツールが必要です。

### 1-2. クラウド環境の確認結果

| ツール | 状態 | 用途 |
|---|---|---|
| Node.js | v22 ✅ | Next.js の実行 |
| npm / pnpm | npm 10 / pnpm あり ✅ | パッケージ管理 |
| Git | 2.43 ✅ | バージョン管理 |
| Docker | コマンドはあるが起動していない ⚠️ | ローカル Supabase（後述） |
| リポジトリ | 空（コミットなし） | ― |

### 1-3. Windows PC で確認していただきたいこと

PowerShell を開いて、以下を 1 行ずつ実行し、結果を教えてください（バージョンが出れば OK、エラーなら未インストール）。

```bash
node -v
```

```bash
git --version
```

```bash
docker --version
```

| ツール | 必須度 | 入手先 |
|---|---|---|
| Node.js（LTS 版） | 手元で動かすなら必須 | nodejs.org |
| Git | 手元で動かすなら必須 | git-scm.com |
| VS Code | 推奨（エディタ） | code.visualstudio.com |
| Docker Desktop | 任意（ローカル Supabase を使う場合） | docker.com |

---

## 2. 技術構成（Phase 1 で使うもの）

| 分類 | 採用案 | 理由 |
|---|---|---|
| フレームワーク | Next.js（App Router・最新安定版） | 画面とサーバー処理を 1 つのプロジェクトで書ける |
| 言語 | TypeScript | 型でミスを早く見つけられる |
| UI | Tailwind CSS | 素早く見た目を整えられる |
| DB・認証 | Supabase（PostgreSQL + Auth） | RLS で企業間分離を DB レベルで強制できる |
| Supabase 接続 | `@supabase/ssr` | Next.js のサーバー側でログイン状態を扱う公式ライブラリ |
| テスト | Vitest + pgTAP（Supabase の DB テスト） | 分離テストを自動化する |
| デプロイ | Vercel（Phase 1 の最後で検討） | Next.js と相性が良い |

**かんたんな全体像**

```mermaid
flowchart LR
    U["ブラウザ（経営者）"] --> N["Next.js（画面＋サーバー処理）"]
    N -->|ログイン中ユーザーとして接続| S["Supabase"]
    S --> A["Auth（ログイン管理）"]
    S --> D["PostgreSQL＋RLS（企業ごとに見える行を制限）"]
```

ポイント：Next.js は「ログイン中のユーザー本人として」DB に接続します。
DB 側（RLS）が「この人はどの企業のデータを見てよいか」を毎回判定するので、
**アプリのコードに不具合があっても、他社のデータは DB が返さない**構造になります。

---

## 3. ディレクトリ構成案

```
ai-consultant/
├─ docs/                       設計書（この文書など）
├─ src/
│  ├─ app/                     画面（URL ごとのフォルダ）
│  │  ├─ (auth)/
│  │  │  ├─ login/             ログイン
│  │  │  ├─ signup/            ユーザー登録
│  │  │  └─ reset-password/    パスワード再設定
│  │  ├─ auth/callback/        メール認証後の戻り先
│  │  ├─ onboarding/           最初の企業アカウント作成
│  │  └─ o/[orgId]/            ← 企業ごとの画面はすべてこの下
│  │     ├─ layout.tsx         所属チェック・企業切替メニュー
│  │     ├─ page.tsx           ホーム
│  │     ├─ consult/           AI経営相談（Phase 3）
│  │     ├─ company/           企業情報（Phase 2）
│  │     ├─ analytics/         経営分析（Phase 4）
│  │     ├─ tasks/             タスク管理（Phase 5）
│  │     ├─ history/           経営履歴（Phase 5）
│  │     └─ settings/          企業設定・メンバー管理
│  ├─ components/              共通部品（ボタン、レイアウト等）
│  ├─ lib/
│  │  ├─ supabase/             Supabase 接続（ブラウザ用・サーバー用）
│  │  └─ ai/                   AI 呼び出し（Phase 3、提供会社を差し替え可能に）
│  ├─ server/                  DB 読み書きの関数（機能ごと）
│  ├─ types/database.ts        DB の型（Supabase CLI で自動生成）
│  └─ middleware.ts            ログイン状態の更新（Next.js 16 以降は proxy.ts）
├─ supabase/
│  ├─ migrations/              DB 変更履歴（SQL）
│  ├─ tests/                   DB の分離テスト（pgTAP）
│  └─ seed.sql                 テスト用の架空データ（企業A・企業B）
├─ tests/                      アプリのテスト（Vitest）
├─ .env.example                必要な環境変数の一覧（値は書かない）
└─ README.md
```

**URL に企業 ID を入れる理由（`/o/[orgId]/...`）**
1 人のユーザーが複数企業に所属しても、「今どの企業を見ているか」が URL で明確になります。
URL を書き換えて他社の ID にしても、RLS が所属を確認するのでデータは返りません。

---

## 4. データベース初期設計

### 4-1. Phase 1 で作るテーブル

要件定義の `users` は、Supabase が持つ `auth.users`（ログイン情報）と、
アプリ用の `profiles`（表示名など）に分けます。パスワードは Supabase が安全に管理し、自前では保存しません。

```mermaid
erDiagram
    auth_users ||--|| profiles : "1対1"
    auth_users ||--o{ organization_members : "所属"
    organizations ||--o{ organization_members : "メンバー"
    organizations ||--o{ organization_invitations : "招待"

    organizations {
        uuid id PK
        text name
        uuid created_by
        timestamptz created_at
    }
    organization_members {
        uuid organization_id PK
        uuid user_id PK
        org_role role "admin / member"
    }
    profiles {
        uuid id PK
        text display_name
    }
    organization_invitations {
        uuid id PK
        uuid organization_id
        text email
        org_role role
        timestamptz expires_at
    }
```

| テーブル | 内容 | 主な列 |
|---|---|---|
| organizations | 企業 | id, name, created_by, created_at, updated_at |
| profiles | ユーザーの表示情報 | id（= auth.users.id）, display_name |
| organization_members | 所属と権限 | organization_id, user_id, role（admin / member） |
| organization_invitations | メンバー招待 | organization_id, email, role, token, expires_at, accepted_at |

### 4-2. SQL 案（抜粋）

```sql
create type public.org_role as enum ('admin', 'member');

create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 100),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  role            public.org_role not null default 'member',
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index on public.organization_members (user_id);

-- 「ログイン中のユーザーはこの企業のメンバーか？」を判定する関数
create function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = (select auth.uid())
  );
$$;

create function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = (select auth.uid())
      and m.role = 'admin'
  );
$$;

-- 企業作成は「企業の作成」と「作成者を管理者として登録」を必ずセットで行う
create function public.create_organization(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.organizations (name, created_by)
    values (p_name, auth.uid()) returning id into v_org;
  insert into public.organization_members (organization_id, user_id, role)
    values (v_org, auth.uid(), 'admin');
  return v_org;
end $$;
revoke execute on function public.create_organization(text) from public, anon;
grant  execute on function public.create_organization(text) to authenticated;
```

### 4-3. RLS（行レベルセキュリティ）のルール

| テーブル | 見る（select） | 追加（insert） | 変更（update） | 削除（delete） |
|---|---|---|---|---|
| organizations | メンバー | 不可（`create_organization` 経由のみ） | 管理者 | Phase 1 では不可 |
| organization_members | 同じ企業のメンバー | 不可（企業作成・招待受諾の関数経由のみ） | 管理者（role 列のみ） | 管理者、または本人（脱退） |
| organization_invitations | 管理者 | 不可（`create_invitation` 経由のみ） | 不可 | 管理者（取り消し） |
| signup_allowed_emails | 不可 | 不可 | 不可 | 不可（運営者が SQL で管理） |
| profiles | 本人と同じ企業のメンバー | 自動作成（登録時のトリガー） | 本人のみ | 不可 |

追加の安全策：
- **最後の管理者は削除・降格できない**（企業が管理者不在になるのを防ぐトリガー）。
  ※ そのため、唯一の管理者のアカウントはそのままでは削除できない。アカウント削除手順（要件 9 章）を決める際に扱う。
- **書き換えられる列を限定**（企業名、表示名、メンバーの role のみ）。企業IDや作成者は変更不可。
- **招待トークンはハッシュのみ保存**。招待の受諾はログイン中ユーザーのメールと招待先が一致する場合のみ。
- **新規登録の制限**：`hook_before_user_created`（Supabase Auth Hook）で、許可リストか有効な招待があるメールだけ登録可。
- 判定関数は `security definer` にして、RLS が自分自身を参照し続ける問題（無限ループ）を避ける。

---

## 5. 企業間データ分離の方式

### 5-1. 4 つの層で守る

| 層 | 内容 |
|---|---|
| ① DB（RLS） | すべての企業データの表に `organization_id` を持たせ、`is_org_member(organization_id)` の行しか見えないようにする。**これが本命の防御** |
| ② DB の参照整合性 | 子データは「親と同じ企業」でしか紐づけられないように複合外部キーを使う（例：メッセージは同じ企業の会話にしか属せない） |
| ③ アプリ | 画面・処理は必ずログイン中ユーザーとして DB に接続。管理者権限キー（service_role）は通常処理で使わない |
| ④ テスト | 企業A・企業Bを作り、「AのユーザーがBのデータを読めない・書けない」ことを自動テストで毎回確認 |

### 5-2. Phase 2 以降の表にも同じ型を当てはめる

今後追加するすべての企業データの表（company_profiles、kpi_records、messages など）は、次の型で作ります。

```sql
organization_id uuid not null references public.organizations(id) on delete cascade
-- + organization_id のインデックス
-- + RLS 有効化
-- + select / insert / update / delete の 4 ポリシー（is_org_member で判定）
```

将来の注意点（今のうちに方針だけ決めておく）：
- **資料ファイル（Storage）**：非公開バケットにし、保存パスを `企業ID/ファイル名` にして、パスの先頭の企業IDで所属を判定する。
- **AI の資料検索（RAG）**：検索関数もログイン中ユーザーの権限で動かし、RLS を通す。他社の資料が AI に渡らないことをテストする。
- **定期分析（Phase 6）**：ユーザーがいない処理なので service_role が必要になる。その場合は企業IDの絞り込みを必須にし、専用テストを追加する。
- **Next.js のキャッシュ**：このバージョンの Next.js は Cache Components が有効。企業データを全ユーザー共有の `use cache` に入れると、他社ユーザーに同じ結果が返る恐れがあるため禁止する。

### 5-3. Phase 1 の分離テスト項目

| # | テスト内容 | 期待結果 |
|---|---|---|
| 1 | ユーザーA が企業B の情報を読む | 0 件 |
| 2 | ユーザーA が企業B の名前を変更する | 失敗 |
| 3 | ユーザーA が自分を企業B のメンバーに追加する | 失敗 |
| 4 | 一般メンバーがメンバーを削除・権限変更する | 失敗 |
| 5 | 最後の管理者を削除・降格する | 失敗 |
| 6 | 未ログインで企業データを読む | 0 件 |
| 7 | URL の orgId を他社に書き換えてアクセス | 画面に入れない／データなし |
| 8 | 期限切れ・他人宛ての招待を受諾する | 失敗 |

---

## 6. 必要なアカウント・設定

| サービス | いつ必要 | 内容・注意点 |
|---|---|---|
| GitHub | 済 | このリポジトリ |
| Supabase | Phase 1 開始時 | **開発用**と**本番用**のプロジェクトを分ける。無料枠で開始可能 |
| Vercel | Phase 1 の最後 | 無料の Hobby プランは非商用向け。有料提供時は Pro プランが必要 |
| メール送信（SMTP） | 本番公開前 | Supabase 標準のメール送信は送信数が非常に少ないため、招待・パスワード再設定を本番で使うには外部メール送信サービスが必要 |
| AI API | Phase 3 | Claude Pro とは別契約・従量課金 |

環境変数（`.env.local` に保存し、GitHub には登録しない。`.env.example` には名前だけ書く）：

| 名前 | 公開してよいか | 用途 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ブラウザに出てよい | Supabase の場所 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ブラウザに出てよい（RLS が守る前提） | ログイン前後の接続（旧名称 anon key） |
| `SUPABASE_SECRET_KEY` | **絶対に非公開** | RLS を無視できる管理キー（旧 service_role）。Phase 1 では使わない |

---

## 7. Phase 1 の実装ステップ（確認ポイント付き）

各ステップの終わりで動作確認・説明を行い、了承をいただいてから次へ進みます。

1. **プロジェクト作成**：Next.js + TypeScript + Tailwind、`.env.example`、README、Lint 設定
2. **DB 作成**：4-2 の SQL をマイグレーションとして作成、RLS 設定、分離テスト（5-3）を作成・実行
3. **認証画面**：登録・ログイン・ログアウト・パスワード再設定
4. **企業作成**：オンボーディング画面、企業切替、`/o/[orgId]` の所属チェック
5. **メンバー管理**：招待・削除・権限変更（管理者のみ）
6. **基本画面**：8 画面の枠（中身は各 Phase で実装）とナビゲーション
7. **デプロイ確認**（任意）：Vercel にプレビュー公開

**進捗（2026-12-16）**：ステップ1・2 完了。DB テスト 50 件合格（`npm run test:db`）。
意図的に RLS を壊すとテストが失敗することも確認済み。
ステップ3 実装済み。開発用 Supabase に接続し、誤ったログイン・招待なし登録の拒否（フック有効）・不正なリンクの拒否を
ブラウザで確認済み。2026-12-16：Vercel に公開し、許可リストのメールで新規登録→ログインできることを確認済み。

ステップ4 実装済み：ログイン後の振り分け（`/dashboard`）、企業作成（`/onboarding`）、企業ページ（`/o/[orgId]`）、企業切替。
企業ページの所属確認は 3 か所で行う：① proxy（入口で所属を確認し、未所属なら移動させる）
② 画面（`requireOrganization` をレイアウトとページの両方で呼ぶ）③ DB の RLS。

ステップ5 実装済み：メンバー一覧・招待リンク発行・招待の取り消し・権限変更・削除・退出、招待リンクのページ（`/invite/[token]`）、
企業作成画面での「自分宛ての招待」表示（招待リンクを失っても参加できる）、メール確認ボタン画面（`/auth/confirm`）。
DB 追加：`profiles.email`（メンバーの識別用。本人も書き換え不可）、`get_invitation_preview`、`list_my_invitations`、`accept_invitation_by_id`。
DB テスト 67 件合格。

ステップ6 実装済み：8画面の枠と画面切り替えメニュー、設定画面（企業名・表示名の変更）、ホームの項目枠（要件 6-1）。

**Phase 1 の残り（本番公開前に必要）**
- 外部のメール送信サービス（SMTP）の設定。Supabase 標準のメール送信では、メール文面の変更ができず、
  Supabase のチームメンバー以外にはメールが届かない。設定後、`supabase/templates/` の文面に差し替える。
- 2人目のユーザーを使った、公開環境での企業間分離の確認（上記のメール設定が前提）。

**判明した課題（ステップ5で対応済み）**：確認メールのリンクを開くと `otp_expired` のエラーになったが、ログインはできた。
会社のメールのセキュリティ機能などが、本人より先にリンクを開いて1回限りのリンクを使ってしまった可能性が高い。
招待メールでも同じことが起こるため、リンクを開いた後に「登録を完了する」ボタンを押す確認画面を挟む方式に変更する
（Supabase のメールテンプレートを `token_hash` 方式に変更する必要あり）。

**Phase 1 完成条件**：MVP 完成条件 1〜3 と 12（Phase 1 範囲）を満たし、5-3 のテストがすべて合格すること。

---

## 8. 決定事項（2026-12-16：すべて推奨案で確定）

| # | 項目 | 選択肢 | 決定 | 影響 |
|---|---|---|---|---|
| 1 | 開発する場所 | A. このクラウド環境で開発し GitHub に保存 / B. Windows PC で開発 | A（手元確認は任意で後から） | B の場合は 1-3 のツールのインストールが先に必要 |
| 2 | Supabase の使い方 | A. Supabase に開発用プロジェクトを作る / B. Docker で PC 内に Supabase を立てる | A | A は設定が簡単。B は無料・オフラインだが Docker が必要で初心者には難しめ |
| 3 | メンバー招待の方式 | A. 招待リンクを管理者がコピーして渡す / B. システムから招待メールを送る | Phase 1 は A、本番前に B | B はメール送信サービスの契約が必要 |
| 4 | 1 ユーザーが複数企業に所属 | A. 可能にする / B. 1 社のみ | A | 設計上は A で作っても負担は小さい。コンサル・顧問用途にも対応できる |
| 5 | 登録方法 | A. メール＋パスワード / B. A に加え Google ログイン | A（B は後から追加可能） | B は Google 側の設定が必要 |
| 6 | 新規登録の制限 | A. 誰でも登録可 / B. 招待された人のみ（実証実験中は閉じる） | B | 実証実験中に知らない人が登録するのを防げる |

---

## 9. 用語メモ（初心者向け）

- **マルチテナント**：1 つのシステムを複数の企業（テナント）が共有し、データは企業ごとに分けて使う方式。
- **RLS（Row Level Security）**：DB が「この人に見せてよい行か」を 1 行ずつ判定する仕組み。
- **マイグレーション**：DB の表の作成・変更を SQL ファイルとして履歴管理すること。どの環境でも同じ DB を再現できる。
- **service_role キー**：RLS を無視できる最強の鍵。漏れると全社のデータが見えるため、サーバー内でのみ・最小限で使う。
- **環境変数**：パスワードや API キーをコードに書かず、外から設定する仕組み。
