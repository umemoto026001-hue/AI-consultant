import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { LAST_ORG_COOKIE, orgIdFromPath } from "@/lib/org/ids";

/** ログインが必要な画面 */
const PROTECTED_PREFIXES = ["/o", "/onboarding", "/dashboard", "/update-password"];
/** ログイン済みなら開く必要のない画面 */
const GUEST_ONLY_PATHS = ["/login", "/signup", "/reset-password"];

function matches(pathname: string, prefixes: string[]) {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * すべてのリクエストの前に実行される処理。
 * 1. ログインセッション（Cookie）を最新の状態に更新する
 * 2. 未ログインでログイン必須の画面を開いたらログイン画面へ移動する
 * 3. 企業ページ（/o/<企業ID>）は、所属していなければ開かせない
 *
 * ※ これは入口での確認。画面側の確認（requireOrganization）と
 *    DB の RLS でも重ねて守っている。
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    publicEnv.supabaseUrl,
    publicEnv.supabasePublishableKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          // セッション Cookie を含む応答を CDN 等にキャッシュさせない
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // トークンの検証と、必要に応じた更新を行う（この呼び出しを削除しないこと）
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  const { pathname, search } = request.nextUrl;

  // 更新されたセッション Cookie を引き継いだまま別の画面へ移動する
  const redirectTo = (path: string) => {
    const res = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() !== "set-cookie" && key.toLowerCase() !== "location") {
        res.headers.set(key, value);
      }
    });
    return res;
  };

  if (!userId) {
    if (matches(pathname, PROTECTED_PREFIXES)) {
      return redirectTo(`/login?next=${encodeURIComponent(pathname + search)}`);
    }
    return response;
  }

  if (matches(pathname, GUEST_ONLY_PATHS)) {
    return redirectTo("/dashboard");
  }

  const orgId = orgIdFromPath(pathname);
  if (orgId === null) {
    return redirectTo("/dashboard");
  }
  if (orgId) {
    // RLS により、所属していない企業の行は取得できない
    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .maybeSingle();

    if (!membership) {
      const res = redirectTo("/dashboard");
      res.cookies.delete(LAST_ORG_COOKIE);
      return res;
    }

    response.cookies.set(LAST_ORG_COOKIE, orgId, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  return response;
}
