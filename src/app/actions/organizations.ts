"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CreateOrgState = { message?: string; name?: string };

/** 企業アカウントの作成（作成者は自動的に企業管理者になる） */
export async function createOrganization(
  _prev: CreateOrgState,
  formData: FormData,
): Promise<CreateOrgState> {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 100) {
    return { name, message: "企業名は1〜100文字で入力してください。" };
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) {
    redirect("/login");
  }

  const { data: orgId, error } = await supabase.rpc("create_organization", {
    p_name: name,
  });
  if (error || typeof orgId !== "string") {
    console.error("[org] create failed", { code: error?.code, message: error?.message });
    return { name, message: "企業アカウントを作成できませんでした。時間をおいて再度お試しください。" };
  }

  redirect(`/o/${orgId}`);
}
