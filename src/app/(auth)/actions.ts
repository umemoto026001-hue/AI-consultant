"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/site-url";
import { toJapaneseAuthMessage } from "@/lib/auth/errors";
import { safeNextPath } from "@/lib/auth/safe-next";
import {
  type FormState,
  PASSWORD_MIN_LENGTH,
  isValidEmail,
  readEmail,
} from "@/lib/auth/form-state";

// ---------------------------------------------------------------------
// ログイン
// ---------------------------------------------------------------------
export async function signIn(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = readEmail(formData);
  const password = String(formData.get("password") ?? "");

  if (!isValidEmail(email) || password.length === 0) {
    return { email, message: "メールアドレスとパスワードを入力してください。" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { email, message: toJapaneseAuthMessage(error) };
  }

  // ログイン前に開こうとしていた画面（サイト内のみ）へ戻る
  redirect(safeNextPath(formData.get("next"), "/dashboard"));
}

// ---------------------------------------------------------------------
// ユーザー登録（招待または許可リストのメールのみ。DB のフックで判定）
// ---------------------------------------------------------------------
export async function signUp(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = readEmail(formData);
  const password = String(formData.get("password") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();

  if (!isValidEmail(email)) {
    return { email, message: "メールアドレスの形式が正しくありません。" };
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      email,
      message: `パスワードは${PASSWORD_MIN_LENGTH}文字以上で入力してください。`,
    };
  }
  if (displayName.length > 100) {
    return { email, message: "表示名は100文字以内で入力してください。" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: `${siteUrl()}/auth/callback?next=/dashboard`,
    },
  });
  if (error) {
    return { email, message: toJapaneseAuthMessage(error) };
  }

  // 既に登録済みのメールでも同じ表示にする（登録の有無を第三者に知らせないため）
  return {
    ok: true,
    message:
      "確認メールを送信しました。メール内のリンクを開いて登録を完了してください。",
  };
}

// ---------------------------------------------------------------------
// パスワード再設定メールの送信
// ---------------------------------------------------------------------
export async function requestPasswordReset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = readEmail(formData);
  if (!isValidEmail(email)) {
    return { email, message: "メールアドレスの形式が正しくありません。" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl()}/auth/callback?next=/update-password`,
  });
  if (error && error.code?.startsWith("over_")) {
    return { email, message: toJapaneseAuthMessage(error) };
  }

  // 登録の有無にかかわらず同じ表示にする
  return {
    ok: true,
    message:
      "登録済みのメールアドレスであれば、パスワード再設定用のメールを送信しました。",
  };
}

// ---------------------------------------------------------------------
// 新しいパスワードの設定（再設定メールのリンクからログインした状態で行う）
// ---------------------------------------------------------------------
export async function updatePassword(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("password_confirm") ?? "");

  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      message: `パスワードは${PASSWORD_MIN_LENGTH}文字以上で入力してください。`,
    };
  }
  if (password !== confirm) {
    return { message: "確認用のパスワードが一致しません。" };
  }

  const supabase = await createClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) {
    return {
      message:
        "リンクの有効期限が切れています。もう一度パスワード再設定メールを送信してください。",
    };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { message: toJapaneseAuthMessage(error) };
  }

  redirect("/dashboard");
}

// ---------------------------------------------------------------------
// ログアウト
// ---------------------------------------------------------------------
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
