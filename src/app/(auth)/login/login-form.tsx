"use client";

import Link from "next/link";
import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "../actions";
import { initialFormState } from "@/lib/auth/form-state";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function LoginForm() {
  const [state, action] = useActionState(signIn, initialFormState);

  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage message={state.message} ok={state.ok} />
      <Suspense fallback={null}>
        <NextPathInput />
      </Suspense>
      <Field label="メールアドレス" name="email" type="email" autoComplete="email" required defaultValue={state.email} />
      <Field label="パスワード" name="password" type="password" autoComplete="current-password" required />
      <SubmitButton pendingText="ログイン中…">ログイン</SubmitButton>
      <div className="flex justify-between text-sm">
        <Link href="/reset-password" className="text-zinc-600 underline-offset-4 hover:underline">
          パスワードを忘れた方
        </Link>
        <Link href="/signup" className="text-zinc-600 underline-offset-4 hover:underline">
          新規登録
        </Link>
      </div>
    </form>
  );
}

/** ログイン前に開こうとしていた画面（?next=...）を送信内容に含める */
function NextPathInput() {
  const next = useSearchParams().get("next") ?? "";
  return <input type="hidden" name="next" value={next} />;
}
