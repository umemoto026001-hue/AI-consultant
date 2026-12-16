"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/actions/members";
import { FormMessage, SubmitButton } from "@/components/form";

/** 招待の受諾ボタン（受諾処理はサーバー側で、本人宛てかを DB が確認する） */
export function AcceptButton({
  action,
  label = "参加する",
}: {
  action: (prev: ActionState) => Promise<ActionState>;
  label?: string;
}) {
  const [state, formAction] = useActionState<ActionState>(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <FormMessage message={state.message} />
      <SubmitButton pendingText="参加中…">{label}</SubmitButton>
    </form>
  );
}
