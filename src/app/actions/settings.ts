"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/org/ids";
import { NO_PERMISSION_MESSAGE, toJapaneseDbMessage } from "@/lib/db-errors";

export type SettingsState = { ok?: boolean; message?: string };

async function authedClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId };
}

/** 企業名の変更（企業管理者のみ。RLS で判定） */
export async function updateOrganizationName(
  orgId: string,
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  if (!isUuid(orgId)) return { message: NO_PERMISSION_MESSAGE };
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 100) {
    return { message: "企業名は1〜100文字で入力してください。" };
  }
  const { supabase } = await authedClient();
  const { data, error } = await supabase
    .from("organizations")
    .update({ name })
    .eq("id", orgId)
    .select("id");
  if (error) return { message: toJapaneseDbMessage(error, "update_org_name") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  refresh();
  return { ok: true, message: "企業名を変更しました。" };
}

/** 自分の表示名の変更（本人のみ。RLS で判定） */
export async function updateDisplayName(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const displayName = String(formData.get("display_name") ?? "").trim();
  if (displayName.length > 100) {
    return { message: "表示名は100文字以内で入力してください。" };
  }
  const { supabase, userId } = await authedClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ display_name: displayName || null })
    .eq("id", userId)
    .select("id");
  if (error) return { message: toJapaneseDbMessage(error, "update_display_name") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  refresh();
  return { ok: true, message: "表示名を変更しました。" };
}
