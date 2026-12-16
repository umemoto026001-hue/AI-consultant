import type { Metadata } from "next";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "新規登録 | AI Management Partner" };

export default function SignupPage() {
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">新規登録</h1>
      <p className="mb-6 text-sm text-zinc-500">
        現在は招待されたメールアドレスのみ登録できます。
      </p>
      <SignupForm />
    </>
  );
}
