"use client";

import { useActionState } from "react";
import { updatePassword } from "../actions";
import { PASSWORD_MIN_LENGTH, initialFormState } from "@/lib/auth/form-state";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function UpdatePasswordForm() {
  const [state, action] = useActionState(updatePassword, initialFormState);

  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage message={state.message} ok={state.ok} />
      <Field
        label="新しいパスワード"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        hint={`${PASSWORD_MIN_LENGTH}文字以上`}
      />
      <Field label="新しいパスワード（確認）" name="password_confirm" type="password" autoComplete="new-password" required />
      <SubmitButton pendingText="保存中…">保存する</SubmitButton>
    </form>
  );
}
