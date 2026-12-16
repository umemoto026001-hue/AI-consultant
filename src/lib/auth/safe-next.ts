/**
 * ログイン後などの移動先として、同じサイト内のパスだけを許可する。
 * 「//evil.example」や「https://evil.example」のような外部サイトへの
 * 誘導（オープンリダイレクト）を防ぐ。
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}
