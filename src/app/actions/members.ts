"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/site-url";
import { isUuid } from "@/lib/org/ids";
import { isValidEmail } from "@/lib/auth/form-state";
import { NO_PERMISSION_MESSAGE, toJapaneseDbMessage } from "@/lib/db-errors";

export type ActionState = { ok?: boolean; message?: string; link?: string; email?: string };

/**
 * 各処理の共通チェック。権限の判定そのものは DB（RLS・関数）が行う。
 * ここでは「ログインしているか」「ID の形式が正しいか」だけを確認する。
 */
async function clientFor(...ids: string[]) {
  if (!ids.every(isUuid)) throw new Error("invalid id");
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId };
}

const ROLES = new Set(["admin", "member"]);

// ---------------------------------------------------------------------
// 招待リンクの発行（企業管理者のみ）
// ---------------------------------------------------------------------
export async function inviteMember(
  orgId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { supabase } = await clientFor(orgId);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "member");

  if (!isValidEmail(email)) {
    return { email, message: "メールアドレスの形式が正しくありません。" };
  }
  if (!ROLES.has(role)) {
    return { email, message: "権限の指定が正しくありません。" };
  }

  const { data: token, error } = await supabase.rpc("create_invitation", {
    p_org: orgId,
    p_email: email,
    p_role: role,
  });
  if (error || typeof token !== "string") {
    return { email, message: toJapaneseDbMessage(error, "create_invitation") };
  }

  refresh();
  return {
    ok: true,
    email,
    link: `${siteUrl()}/invite/${token}`,
    message: `${email} さんへの招待リンクを発行しました（有効期限7日間）。`,
  };
}

// ---------------------------------------------------------------------
// 招待の取り消し（企業管理者のみ。RLS で判定）
// ---------------------------------------------------------------------
export async function revokeInvitation(
  orgId: string,
  invitationId: string,
): Promise<ActionState> {
  const { supabase } = await clientFor(orgId, invitationId);
  const { data, error } = await supabase
    .from("organization_invitations")
    .delete()
    .eq("organization_id", orgId)
    .eq("id", invitationId)
    .select("id");
  if (error) return { message: toJapaneseDbMessage(error, "revoke_invitation") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// 権限の変更（企業管理者のみ。最後の管理者は降格できない）
// ---------------------------------------------------------------------
export async function changeMemberRole(
  orgId: string,
  userId: string,
  role: string,
): Promise<ActionState> {
  const { supabase } = await clientFor(orgId, userId);
  if (!ROLES.has(role)) return { message: "権限の指定が正しくありません。" };

  const { data, error } = await supabase
    .from("organization_members")
    .update({ role })
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return { message: toJapaneseDbMessage(error, "change_role") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// メンバーの削除（企業管理者のみ）・自分の退出
// ---------------------------------------------------------------------
export async function removeMember(
  orgId: string,
  userId: string,
): Promise<ActionState> {
  const { supabase, userId: me } = await clientFor(orgId, userId);
  const { data, error } = await supabase
    .from("organization_members")
    .delete()
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return { message: toJapaneseDbMessage(error, "remove_member") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };

  if (userId === me) {
    // 自分が退出した場合は、この企業の画面にはもう入れない
    redirect("/dashboard");
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// 招待の受諾（招待リンクから / 自分宛て招待の一覧から）
// ---------------------------------------------------------------------
// （useActionState から呼ぶため、戻り値は ActionState。前回の状態は使わない）
export async function acceptInvitationByToken(token: string): Promise<ActionState> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);

  const { data: orgId, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error || typeof orgId !== "string") {
    return { message: toJapaneseDbMessage(error, "accept_invitation") };
  }
  redirect(`/o/${orgId}`);
}

export async function acceptInvitationById(invitationId: string): Promise<ActionState> {
  const { supabase } = await clientFor(invitationId);
  const { data: orgId, error } = await supabase.rpc("accept_invitation_by_id", {
    p_invitation_id: invitationId,
  });
  if (error || typeof orgId !== "string") {
    return { message: toJapaneseDbMessage(error, "accept_invitation_by_id") };
  }
  redirect(`/o/${orgId}`);
}
