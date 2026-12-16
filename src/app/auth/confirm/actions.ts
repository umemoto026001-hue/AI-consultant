"use server";

import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/safe-next";

const ALLOWED_TYPES = new Set<EmailOtpType>([
  "signup",
  "email",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
]);

/**
 * メールのリンクの確認（ボタンを押したときだけ実行する）。
 * メールのセキュリティ機能がリンクを自動で開いても、
 * ボタンは押されないので 1 回限りのリンクが先に使われない。
 */
export async function confirmEmailLink(formData: FormData): Promise<void> {
  const tokenHash = String(formData.get("token_hash") ?? "");
  const type = String(formData.get("type") ?? "") as EmailOtpType;
  const next = safeNextPath(
    formData.get("next"),
    type === "recovery" ? "/update-password" : "/dashboard",
  );

  if (!tokenHash || !ALLOWED_TYPES.has(type)) {
    redirect("/auth/error");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  redirect(error ? "/auth/error" : next);
}
