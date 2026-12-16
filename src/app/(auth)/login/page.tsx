import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "ログイン | AI Management Partner" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">ログイン</h1>
      <LoginForm />
    </>
  );
}
