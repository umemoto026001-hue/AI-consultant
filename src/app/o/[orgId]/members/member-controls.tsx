"use client";

import { useState, useTransition } from "react";
import {
  changeMemberRole,
  removeMember,
  revokeInvitation,
  type ActionState,
} from "@/app/actions/members";
import type { OrgRole } from "@/lib/org/types";

const buttonClass =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

/** メンバー1人分の操作（権限変更・削除・退出） */
export function MemberControls({
  orgId,
  userId,
  role,
  isSelf,
  canManage,
  roleLabel,
}: {
  orgId: string;
  userId: string;
  role: OrgRole;
  isSelf: boolean;
  canManage: boolean;
  roleLabel: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  const run = (fn: () => Promise<ActionState>) =>
    startTransition(async () => {
      setError(undefined);
      const result = await fn();
      if (!result.ok) setError(result.message);
    });

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        {canManage ? (
          <select
            aria-label="権限"
            value={role}
            disabled={pending}
            onChange={(e) => {
              const next = e.target.value;
              if (isSelf && next === "member" &&
                  !confirm("自分を一般メンバーに変更すると、メンバー管理ができなくなります。よろしいですか？")) {
                return;
              }
              run(() => changeMemberRole(orgId, userId, next));
            }}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="admin">企業管理者</option>
            <option value="member">一般メンバー</option>
          </select>
        ) : (
          <span className="text-xs text-zinc-500">{roleLabel}</span>
        )}

        {isSelf ? (
          <button
            type="button"
            disabled={pending}
            className={buttonClass}
            onClick={() => {
              if (confirm("この企業から退出しますか？再び参加するには招待が必要です。")) {
                run(() => removeMember(orgId, userId));
              }
            }}
          >
            退出
          </button>
        ) : canManage ? (
          <button
            type="button"
            disabled={pending}
            className={buttonClass}
            onClick={() => {
              if (confirm("このメンバーを企業から削除しますか？")) {
                run(() => removeMember(orgId, userId));
              }
            }}
          >
            削除
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p> : null}
    </div>
  );
}

export function RevokeInvitationButton({
  orgId,
  invitationId,
}: {
  orgId: string;
  invitationId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={buttonClass}
        onClick={() =>
          startTransition(async () => {
            const result = await revokeInvitation(orgId, invitationId);
            setError(result.ok ? undefined : result.message);
          })
        }
      >
        取り消し
      </button>
      {error ? <p role="alert" className="text-xs text-red-700">{error}</p> : null}
    </div>
  );
}
