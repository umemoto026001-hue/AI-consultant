import type { Metadata } from "next";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "パスワード再設定 | AI Management Partner" };

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">パスワード再設定</h1>
      <p className="mb-6 text-sm text-zinc-500">
        登録したメールアドレスに、再設定用のリンクを送ります。
      </p>
      <ResetPasswordForm />
    </>
  );
}
