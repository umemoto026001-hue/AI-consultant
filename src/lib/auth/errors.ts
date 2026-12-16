import type { AuthError } from "@supabase/supabase-js";

/**
 * Supabase Auth のエラーを、利用者向けの日本語メッセージに変換する。
 * 内部の詳しいエラー内容は画面に出さない（攻撃のヒントになるため）。
 */
export function toJapaneseAuthMessage(error: AuthError): string {
  switch (error.code) {
    case "invalid_credentials":
      return "メールアドレスまたはパスワードが正しくありません。";
    case "email_not_confirmed":
      return "メールアドレスの確認が完了していません。届いた確認メールのリンクを開いてください。";
    case "weak_password":
      return "パスワードが弱すぎます。より長く、推測されにくいものにしてください。";
    case "same_password":
      return "現在と同じパスワードは使えません。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "操作が集中しています。しばらく時間をおいてから再度お試しください。";
    case "signup_disabled":
      return "現在、新規登録を受け付けていません。";
  }

  // 登録制限フック（hook_before_user_created）による拒否
  if (error.status === 403 && error.message.includes("招待")) {
    return error.message;
  }

  // 想定外のエラーは原因調査のためサーバーのログにだけ残す
  console.error("[auth] unexpected error", {
    code: error.code,
    status: error.status,
    message: error.message,
  });
  return "処理に失敗しました。時間をおいて再度お試しください。";
}
