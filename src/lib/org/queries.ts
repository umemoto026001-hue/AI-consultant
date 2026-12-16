import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "./ids";
import type { MyOrganization, OrgRole } from "./types";

/**
 * ログイン中のユーザーを取得する。未ログインならログイン画面へ。
 * （cache により 1 回のリクエスト内では 1 度だけ実行される）
 */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");
  return { id: claims.sub, email: (claims.email as string | undefined) ?? "" };
});

/** 自分が所属している企業の一覧（RLS により他社は含まれない） */
export const getMyOrganizations = cache(async (): Promise<MyOrganization[]> => {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("role, created_at, organizations(id, name)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (error) throw new Error(`failed to load organizations: ${error.message}`);

  return (data ?? []).flatMap((row) => {
    const org = row.organizations as unknown as { id: string; name: string } | null;
    return org ? [{ id: org.id, name: org.name, role: row.role as OrgRole }] : [];
  });
});

/**
 * 企業ページで必ず呼ぶ所属チェック。
 * 所属していない・存在しない企業の場合は「見つかりません」を返す
 * （他社の企業IDが存在するかどうかも分からないようにするため）。
 *
 * レイアウトだけでなく各ページ・各処理でも呼ぶこと
 * （Next.js ではレイアウトとページが並行して実行されるため）。
 */
export async function requireOrganization(orgId: string): Promise<MyOrganization> {
  if (!isUuid(orgId)) notFound();
  const orgs = await getMyOrganizations();
  const org = orgs.find((o) => o.id === orgId.toLowerCase());
  if (!org) notFound();
  return org;
}
