import type { PostgrestError } from "@supabase/supabase-js";

/**
 * DB（関数・RLS）のエラーを利用者向けの日本語に変換する。
 * 想定外のエラーはサーバーのログにだけ詳細を残す。
 */
export function toJapaneseDbMessage(error: PostgrestError | null, context: string): string {
  const message = error?.message ?? "";
  if (message.includes("organization must keep at least one admin")) {
    return "企業には少なくとも1人の企業管理者が必要です。先に他のメンバーを企業管理者にしてください。";
  }
  if (message.includes("user is already a member")) {
    return "このメールアドレスの方は、すでにメンバーです。";
  }
  if (message.includes("invalid or expired invitation")) {
    return "招待が無効か、有効期限が切れています。招待した方に、新しい招待リンクを発行してもらってください。";
  }
  if (error?.code === "42501") {
    return "この操作を行う権限がありません。";
  }
  console.error(`[db] ${context}`, { code: error?.code, message });
  return "処理に失敗しました。時間をおいて再度お試しください。";
}

export const NO_PERMISSION_MESSAGE = "この操作を行う権限がありません。";
