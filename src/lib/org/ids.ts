const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** 最後に開いた企業を覚えておく Cookie（ログイン後にその企業を開くため） */
export const LAST_ORG_COOKIE = "last_org_id";

/** URL が /o/<企業ID>/... の形なら企業IDを返す */
export function orgIdFromPath(pathname: string): string | null | undefined {
  const m = pathname.match(/^\/o\/([^/]+)/);
  if (!m) return undefined; // 企業ページではない
  return isUuid(m[1]) ? m[1].toLowerCase() : null; // null = 形式不正
}
