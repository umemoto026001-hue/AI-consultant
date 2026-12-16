"use client";

import { useState, useTransition } from "react";
import { deleteConversation, renameConversation } from "@/app/actions/consult";

/** 相談の題名の変更と削除（本人のみ） */
export function ConversationActions({
  orgId,
  conversationId,
  title,
}: {
  orgId: string;
  conversationId: string;
  title: string;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (editing) {
    return (
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const result = await renameConversation(conversationId, value);
            if (result.ok) {
              setEditing(false);
              setMessage(null);
            } else {
              setMessage(result.message ?? "変更できませんでした。");
            }
          });
        }}
      >
        <label htmlFor="conversation-title" className="sr-only">
          相談の題名
        </label>
        <input
          id="conversation-title"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={100}
          className="min-w-0 flex-1 rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white disabled:opacity-60 dark:bg-zinc-50 dark:text-zinc-900">
          保存
        </button>
        <button type="button" onClick={() => setEditing(false)} className="px-2 py-1.5 text-sm text-zinc-500">
          キャンセル
        </button>
        {message ? <p role="alert" className="w-full text-sm text-red-700">{message}</p> : null}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="min-w-0 truncate text-lg font-semibold">{title}</h2>
      <div className="flex gap-3 text-sm text-zinc-500">
        <button type="button" onClick={() => setEditing(true)} className="hover:underline">
          題名を変更
        </button>
        <button
          type="button"
          disabled={pending}
          className="text-red-700 hover:underline disabled:opacity-60"
          onClick={() => {
            if (!window.confirm("この相談を削除しますか？ 削除すると元に戻せません。")) return;
            startTransition(async () => {
              const result = await deleteConversation(orgId, conversationId);
              if (result?.message) setMessage(result.message);
            });
          }}
        >
          削除
        </button>
      </div>
      {message ? <p role="alert" className="w-full text-sm text-red-700">{message}</p> : null}
    </div>
  );
}
