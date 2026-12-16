import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";

/**
 * すべてのリクエストの前に、ログインセッション（Cookie）を最新の状態に更新する。
 * 画面ごとのアクセス制御（ログイン必須・企業の所属確認）は Phase 1 の
 * ステップ3〜4 で追加する。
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
  await supabase.auth.getClaims();

  return response;
}
