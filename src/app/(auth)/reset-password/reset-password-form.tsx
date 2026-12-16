"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "../actions";
import { initialFormState } from "@/lib/auth/form-state";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function ResetPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, initialFormState);

  if (state.ok) {
    return <FormMessage message={state.message} ok />;
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage message={state.message} />
      <Field label="メールアドレス" name="email" type="email" autoComplete="email" required defaultValue={state.email} />
      <SubmitButton pendingText="送信中…">再設定メールを送る</SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login" className="text-zinc-600 underline-offset-4 hover:underline">
          ログインに戻る
        </Link>
      </p>
    </form>
  );
}
