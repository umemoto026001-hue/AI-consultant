import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { LAST_ORG_COOKIE, isUuid } from "@/lib/org/ids";

/**
 * ログイン後の振り分け。
 * - 企業に未所属 → 企業作成（/onboarding）
 * - 前回開いた企業にまだ所属している → その企業
 * - それ以外 → 最初に所属した企業
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { data: rows } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  const ids = (rows ?? []).map((r) => r.organization_id as string);
  if (ids.length === 0) {
    return NextResponse.redirect(new URL("/onboarding", request.url));
  }

  const last = request.cookies.get(LAST_ORG_COOKIE)?.value;
  const target = isUuid(last) && ids.includes(last) ? last : ids[0];
  return NextResponse.redirect(new URL(`/o/${target}`, request.url));
}
