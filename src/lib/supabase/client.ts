import { createBrowserClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";

/**
 * ブラウザ（Client Component）用の Supabase クライアント。
 * ログイン中ユーザーとして接続するため、DB の RLS によって
 * 所属企業のデータしか取得できない。
 */
export function createClient() {
  return createBrowserClient(
    publicEnv.supabaseUrl,
    publicEnv.supabasePublishableKey,
  );
}
