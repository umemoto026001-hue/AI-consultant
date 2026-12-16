"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signUp } from "../actions";
import { PASSWORD_MIN_LENGTH, initialFormState } from "@/lib/auth/form-state";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function SignupForm() {
  const [state, action] = useActionState(signUp, initialFormState);

  if (state.ok) {
    return <FormMessage message={state.message} ok />;
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage message={state.message} />
      <Field label="表示名" name="display_name" autoComplete="name" maxLength={100} placeholder="例：山田 太郎" />
      <Field label="メールアドレス" name="email" type="email" autoComplete="email" required defaultValue={state.email} />
      <Field
        label="パスワード"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        hint={`${PASSWORD_MIN_LENGTH}文字以上`}
      />
      <SubmitButton pendingText="送信中…">登録する</SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login" className="text-zinc-600 underline-offset-4 hover:underline">
          登録済みの方はログイン
        </Link>
      </p>
    </form>
  );
}
