"use client";

import { useRouter } from "next/navigation";
import type { MyOrganization } from "@/lib/org/types";

const NEW_ORG = "__new__";

/** 所属企業の切り替えメニュー */
export function OrgSwitcher({
  current,
  organizations,
}: {
  current: string;
  organizations: MyOrganization[];
}) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only">企業を切り替える</span>
      <select
        value={current}
        onChange={(e) => {
          const value = e.target.value;
          router.push(value === NEW_ORG ? "/onboarding" : `/o/${value}`);
        }}
        className="max-w-[16rem] truncate rounded-md border border-zinc-300 bg-white px-2 py-1.5 font-medium dark:border-zinc-700 dark:bg-zinc-900"
      >
        {organizations.map((org) => (
          <option key={org.id} value={org.id}>
            {org.name}
          </option>
        ))}
        <option value={NEW_ORG}>＋ 新しい企業を作成</option>
      </select>
    </label>
  );
}
