"use client";

import { useActionState } from "react";
import {
  updateDisplayName,
  updateOrganizationName,
  type SettingsState,
} from "@/app/actions/settings";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function OrganizationNameForm({ orgId, name }: { orgId: string; name: string }) {
  const [state, action] = useActionState<SettingsState, FormData>(
    updateOrganizationName.bind(null, orgId),
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage message={state.message} ok={state.ok} />
      <Field label="企業名" name="name" required maxLength={100} defaultValue={name} />
      <div><SubmitButton pendingText="保存中…">保存</SubmitButton></div>
    </form>
  );
}

export function DisplayNameForm({ displayName }: { displayName: string }) {
  const [state, action] = useActionState<SettingsState, FormData>(updateDisplayName, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage message={state.message} ok={state.ok} />
      <Field
        label="表示名"
        name="display_name"
        maxLength={100}
        defaultValue={displayName}
        hint="メンバー一覧などに表示されます"
      />
      <div><SubmitButton pendingText="保存中…">保存</SubmitButton></div>
    </form>
  );
}
