"use client";

import { useActionState } from "react";
import { createOrganization } from "@/app/actions/organizations";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function CreateOrgForm() {
  const [state, action] = useActionState(createOrganization, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage message={state.message} />
      <Field
        label="企業名"
        name="name"
        required
        maxLength={100}
        defaultValue={state.name}
        placeholder="例：株式会社サンプル"
        hint="あとから変更できます"
      />
      <SubmitButton pendingText="作成中…">企業アカウントを作成</SubmitButton>
    </form>
  );
}
