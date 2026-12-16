"use client";

import { useActionState, useState, useTransition } from "react";
import { createGoal, deleteGoal, updateGoal, type FormResult } from "@/app/actions/company";
import {
  GOAL_CATEGORY_LABEL,
  GOAL_HORIZON_LABEL,
  GOAL_STATUS_LABEL,
  type GoalCategory,
  type GoalHorizon,
  type GoalStatus,
} from "@/lib/company/fields";
import { Field, FormMessage, SubmitButton, TextAreaField } from "@/components/form";

export type GoalRow = {
  id: string;
  title: string;
  category: GoalCategory;
  horizon: GoalHorizon;
  target_value: number | string | null;
  unit: string | null;
  due_on: string | null;
  note: string | null;
  status: GoalStatus;
};

const selectClass =
  "rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900";

function Select<T extends string>({
  label,
  name,
  options,
  defaultValue,
}: {
  label: string;
  name: string;
  options: Record<T, string>;
  defaultValue: T;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-zinc-800 dark:text-zinc-200">{label}</span>
      <select name={name} defaultValue={defaultValue} className={selectClass}>
        {(Object.entries(options) as [T, string][]).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function GoalFields({ goal }: { goal?: GoalRow }) {
  return (
    <>
      <Field label="目標" name="title" required maxLength={200} defaultValue={goal?.title} placeholder="例：年間売上 3,000万円を達成する" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="期間" name="horizon" options={GOAL_HORIZON_LABEL} defaultValue={goal?.horizon ?? "1y"} />
        <Select label="分類" name="category" options={GOAL_CATEGORY_LABEL} defaultValue={goal?.category ?? "revenue"} />
        <Select label="状況" name="status" options={GOAL_STATUS_LABEL} defaultValue={goal?.status ?? "active"} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label="数値目標（任意）"
          name="target_value"
          inputMode="decimal"
          defaultValue={goal?.target_value != null ? String(goal.target_value) : ""}
          placeholder="例：30000000"
        />
        <Field label="単位" name="unit" maxLength={20} defaultValue={goal?.unit ?? ""} placeholder="例：円、人、件" />
        <Field label="期限（任意）" name="due_on" type="date" defaultValue={goal?.due_on ?? ""} />
      </div>
      <TextAreaField label="補足・背景（任意）" name="note" rows={2} maxLength={5000} defaultValue={goal?.note ?? ""} />
    </>
  );
}

export function GoalForm({ orgId }: { orgId: string }) {
  const [state, action] = useActionState<FormResult & { added?: number }, FormData>(
    async (prev, formData) => {
      const result = await createGoal(orgId, prev, formData);
      return { ...result, added: (prev.added ?? 0) + (result.ok ? 1 : 0) };
    },
    {},
  );
  return (
    // 追加に成功したら入力欄を空に戻す（key を変えて作り直す）
    <form key={state.added ?? 0} action={action} className="flex flex-col gap-3">
      <FormMessage message={state.message} ok={state.ok} />
      <GoalFields />
      <div>
        <SubmitButton pendingText="追加中…">追加する</SubmitButton>
      </div>
    </form>
  );
}

function formatTarget(goal: GoalRow): string | null {
  if (goal.target_value == null) return null;
  const n = Number(goal.target_value);
  return `${Number.isFinite(n) ? n.toLocaleString("ja-JP") : goal.target_value}${goal.unit ?? ""}`;
}

export function GoalItem({ goal }: { goal: GoalRow }) {
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [state, action] = useActionState<FormResult, FormData>(
    async (prev, formData) => {
      const result = await updateGoal(goal.id, prev, formData);
      if (result.ok) setEditing(false);
      return result;
    },
    {},
  );

  if (editing) {
    return (
      <li className="rounded-xl border border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-950">
        <form action={action} className="flex flex-col gap-3">
          <FormMessage message={state.message} ok={state.ok} />
          <GoalFields goal={goal} />
          <div className="flex gap-2">
            <SubmitButton pendingText="保存中…">保存</SubmitButton>
            <button type="button" onClick={() => setEditing(false)} className="rounded-md px-3 text-sm text-zinc-600 hover:underline">
              キャンセル
            </button>
          </div>
        </form>
      </li>
    );
  }

  const target = formatTarget(goal);
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="min-w-0 flex-1">
        <p className={"text-sm font-medium " + (goal.status === "cancelled" ? "text-zinc-400 line-through" : "")}>
          {goal.title}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          {GOAL_CATEGORY_LABEL[goal.category]}・{GOAL_STATUS_LABEL[goal.status]}
          {target ? `・目標値 ${target}` : ""}
          {goal.due_on ? `・期限 ${goal.due_on}` : ""}
        </p>
        {goal.note ? <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-400">{goal.note}</p> : null}
        {error ? <p role="alert" className="mt-2 text-xs text-red-700">{error}</p> : null}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setEditing(true)} className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
          編集
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!confirm("この目標を削除しますか？")) return;
            startTransition(async () => {
              const result = await deleteGoal(goal.id);
              setError(result.ok ? undefined : result.message);
            });
          }}
          className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          削除
        </button>
      </div>
    </li>
  );
}
