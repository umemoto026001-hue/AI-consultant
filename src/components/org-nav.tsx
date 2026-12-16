"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { path: "", label: "ホーム" },
  { path: "/consult", label: "AI経営相談" },
  { path: "/company", label: "企業情報" },
  { path: "/analytics", label: "経営分析" },
  { path: "/tasks", label: "タスク" },
  { path: "/history", label: "経営履歴" },
  { path: "/members", label: "メンバー" },
  { path: "/settings", label: "設定" },
] as const;

/** 企業ページの画面切り替えメニュー（今いる画面を強調表示） */
export function OrgNav({ orgId }: { orgId: string }) {
  const pathname = usePathname();
  const base = `/o/${orgId}`;

  return (
    <nav aria-label="メニュー" className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mx-auto flex w-full max-w-5xl gap-1 overflow-x-auto px-4">
        {ITEMS.map((item) => {
          const href = base + item.path;
          const active = item.path === "" ? pathname === base : pathname.startsWith(href);
          return (
            <Link
              key={item.path}
              href={href}
              aria-current={active ? "page" : undefined}
              className={
                "shrink-0 border-b-2 px-3 py-2.5 text-sm " +
                (active
                  ? "border-zinc-900 font-medium text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                  : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100")
              }
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
