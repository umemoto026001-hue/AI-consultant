/**
 * 確認メール・パスワード再設定メールに載せるリンクの戻り先。
 * リクエストの Host ヘッダーではなく環境変数から決めることで、
 * 第三者がメール内のリンクを別サイトに向けることを防ぐ。
 */
export function siteUrl(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return url.replace(/\/+$/, "");
}
