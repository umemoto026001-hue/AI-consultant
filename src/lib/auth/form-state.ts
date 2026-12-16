export type FormState = {
  /** 成功・失敗のメッセージ */
  message?: string;
  /** 成功時は true（画面にメール送信完了などを表示する） */
  ok?: boolean;
  /** 入力内容（エラー時に入力し直さなくて済むように戻す。パスワードは戻さない） */
  email?: string;
};

export const initialFormState: FormState = {};

export const PASSWORD_MIN_LENGTH = 8;

export function readEmail(formData: FormData): string {
  return String(formData.get("email") ?? "").trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}
