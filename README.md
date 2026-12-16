# AI Management Partner

経営者とAIがペアとなり、課題発見から戦略立案・実行・効果検証までを継続的に支援するマルチテナント型SaaS。

## ドキュメント

- [要件定義書・基本設計書 v0.1](docs/00-requirements-v0.1.md)
- [Phase 1 詳細設計（開発基盤）](docs/01-phase1-design.md)
- [Phase 2 詳細設計（企業情報管理）](docs/02-phase2-design.md)
- [Phase 3 詳細設計（AI経営相談）](docs/03-phase3-design.md)

## 現在の状況

- Phase 1（開発基盤）：実装済み（メール送信の設定のみ保留）
- Phase 2（企業情報管理）：実装済み・公開環境でプロフィールの保存を確認済み（資料のアップロード・検索は確認待ち）
- Phase 3（AI経営相談）：実装済み・公開環境での確認待ち（Anthropic の API キー登録が必要）

Phase 1 の内訳：

- [x] ステップ1：Next.js プロジェクト作成・Supabase 接続コード
- [x] ステップ2：DB（企業・メンバー・招待）と RLS、企業間分離テスト
- [x] ステップ3：ログイン・登録・パスワード再設定（Vercel 公開環境で登録・ログインを確認済み）
- [x] ステップ7（前倒し）：Vercel への公開
- [x] ステップ4：企業作成・企業切替（公開環境での確認待ち）
- [x] ステップ5：メンバー招待・管理（公開環境での確認待ち）
- [x] ステップ6：基本画面（8画面の枠・メニュー・設定画面）

## 構成

| 場所 | 内容 |
|---|---|
| `src/app/` | 画面（Next.js App Router） |
| `src/lib/supabase/` | Supabase 接続（ブラウザ用・サーバー用・セッション更新用） |
| `src/lib/ai/` | AI 呼び出し（AI 会社ごとの実装をここに閉じ込める） |
| `src/lib/consult/` | AI に渡す企業情報・回答ルールの組み立て |
| `src/app/api/consult/` | AI 相談の送信口（回答を少しずつ返す） |
| `src/proxy.ts` | リクエストごとのログインセッション更新 |
| `supabase/migrations/` | DB の変更履歴（SQL） |
| `supabase/tests/` | 企業間データ分離テスト（pgTAP） |
| `scripts/test-db-local.sh` | DB テストを一時 PostgreSQL で実行するスクリプト |

## 開発用コマンド

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー起動（http://localhost:3000） |
| `npm run build` | 本番ビルド |
| `npm run lint` / `npm run typecheck` | コードチェック |
| `npm run test:db` | DB の分離テスト（PostgreSQL と pgTAP が必要） |
| `npm test` | 資料の読み取り・AI 相談（にせの AI を使用）の自動テスト |
| `npm run test:db:supabase` | Supabase CLI のローカル環境でテスト（Docker が必要） |

## Supabase プロジェクトへの反映

1. `supabase/migrations/` の SQL を Supabase に適用する（SQL Editor に貼り付けて実行、または `npx supabase db push`）。
2. ダッシュボードの **Authentication > Hooks** で「Before User Created」を有効にし、関数 `public.hook_before_user_created` を選ぶ（招待制の登録制限）。
3. （外部のメール送信サービスを設定した後）**Authentication > Emails（Email Templates）** で、`supabase/templates/` の文面に差し替える
   - Confirm signup → `confirm-signup.html`
   - Reset password → `reset-password.html`
   （リンクを開いた後にボタンを押す方式。メールのセキュリティ機能がリンクを先に使ってしまうのを防ぐ）
4. 最初の管理者のメールを許可リストに登録する：
   `insert into public.signup_allowed_emails (email) values ('you@example.com');`
5. （Phase 3）Vercel の環境変数に `ANTHROPIC_API_KEY` を登録する（Sensitive にする。`NEXT_PUBLIC_` は付けない）。
6. （Phase 3）企業ごとの月の相談回数の上限（初期値 300 回）を変えるときは、SQL Editor で実行する：
   `update public.organizations set ai_monthly_limit = 500 where id = '企業ID';`

## 秘密情報のルール

- `.env.local` は Git に登録しない（`.gitignore` 済み）。
- `NEXT_PUBLIC_` で始まる変数はブラウザに公開される。秘密のキーには絶対に付けない。
- `ANTHROPIC_API_KEY` はサーバーだけで使う（`src/lib/ai/` は `server-only` で、ブラウザ用のコードに入らない）。
