"use client";

import { useActionState, useState } from "react";
import { inviteMember, type ActionState } from "@/app/actions/members";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function InviteForm({ orgId }: { orgId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(
    inviteMember.bind(null, orgId),
    {},
  );

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field
            label="メールアドレス"
            name="email"
            type="email"
            required
            defaultValue={state.ok ? "" : state.email}
            key={state.link ?? "form"}
          />
        </div>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-zinc-800 dark:text-zinc-200">権限</span>
          <select
            name="role"
            defaultValue="member"
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="member">一般メンバー</option>
            <option value="admin">企業管理者</option>
          </select>
        </label>
        <SubmitButton pendingText="発行中…">招待リンクを発行</SubmitButton>
      </form>
      <FormMessage message={state.message} ok={state.ok} />
      {state.link ? <CopyableLink link={state.link} /> : null}
    </div>
  );
}

function CopyableLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-xs text-zinc-500">
        このリンクは今だけ表示されます。閉じる前にコピーしてください（再表示が必要な場合は、もう一度発行してください）。
      </p>
      <div className="flex gap-2">
        <input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
        />
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900"
        >
          {copied ? "コピーしました" : "コピー"}
        </button>
      </div>
    </div>
  );
}
