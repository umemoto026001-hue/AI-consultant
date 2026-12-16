import type { Metadata } from "next";
import { UpdatePasswordForm } from "./update-password-form";

export const metadata: Metadata = { title: "新しいパスワード | AI Management Partner" };

export default function UpdatePasswordPage() {
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">新しいパスワードの設定</h1>
      <UpdatePasswordForm />
    </>
  );
}
