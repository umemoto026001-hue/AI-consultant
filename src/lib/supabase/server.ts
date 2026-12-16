import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env";

/**
 * サーバー（Server Component / Server Action / Route Handler）用の Supabase クライアント。
 *
 * - リクエストごとに新しく作ること（使い回すと別ユーザーのセッションが混ざる危険がある）。
 * - ログイン中ユーザーとして接続するため、RLS が企業間のデータ分離を強制する。
 * - 企業データを `use cache`（全ユーザー共有のキャッシュ）に入れてはいけない。
 *   他社ユーザーに同じ結果が返り、データ漏えいにつながる。
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    publicEnv.supabaseUrl,
    publicEnv.supabasePublishableKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Server Component からは Cookie を書き込めない。
            // セッションの更新は src/proxy.ts が担当するので無視してよい。
          }
        },
      },
    },
  );
}
