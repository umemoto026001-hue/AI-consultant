"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/org/ids";
import { NO_PERMISSION_MESSAGE, toJapaneseDbMessage } from "@/lib/db-errors";

async function authedClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  return supabase;
}

/** 新しい相談を作る（題名は最初の質問の冒頭から自動で付ける） */
export async function createConversation(
  orgId: string,
  firstQuestion: string,
): Promise<{ id?: string; message?: string }> {
  if (!isUuid(orgId)) return { message: NO_PERMISSION_MESSAGE };
  const supabase = await authedClient();
  const title = firstQuestion.replace(/\s+/g, " ").trim().slice(0, 40) || "新しい相談";
  const { data, error } = await supabase.rpc("create_conversation", {
    p_org: orgId,
    p_title: title,
  });
  if (error || typeof data !== "string") {
    return { message: toJapaneseDbMessage(error, "create_conversation") };
  }
  return { id: data };
}

/** 相談の題名を変える（本人のみ。RLS で判定） */
export async function renameConversation(
  conversationId: string,
  title: string,
): Promise<{ ok?: boolean; message?: string }> {
  if (!isUuid(conversationId)) return { message: NO_PERMISSION_MESSAGE };
  const trimmed = title.trim();
  if (trimmed.length < 1 || trimmed.length > 100) {
    return { message: "題名は1〜100文字で入力してください。" };
  }
  const supabase = await authedClient();
  const { data, error } = await supabase
    .from("conversations")
    .update({ title: trimmed })
    .eq("id", conversationId)
    .select("id");
  if (error) return { message: toJapaneseDbMessage(error, "rename_conversation") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  refresh();
  return { ok: true };
}

/** 相談を削除する（本人のみ）。削除後は相談の一覧へ戻る */
export async function deleteConversation(orgId: string, conversationId: string) {
  if (!isUuid(orgId) || !isUuid(conversationId)) return { message: NO_PERMISSION_MESSAGE };
  const supabase = await authedClient();
  const { data, error } = await supabase
    .from("conversations")
    .delete()
    .eq("id", conversationId)
    .select("id");
  if (error) return { message: toJapaneseDbMessage(error, "delete_conversation") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  redirect(`/o/${orgId}/consult`);
}
