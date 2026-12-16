"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
});

/** 自分の相談の一覧（開いている相談を強調する） */
export function ConversationList({
  orgId,
  items,
}: {
  orgId: string;
  items: { id: string; title: string; updatedAt: string }[];
}) {
  const pathname = usePathname();
  if (items.length === 0) {
    return <p className="text-sm text-zinc-500">まだ相談はありません。</p>;
  }
  return (
    <nav aria-label="過去の相談">
      <ul className="flex flex-col gap-1">
        {items.map((c) => {
          const href = `/o/${orgId}/consult/${c.id}`;
          const active = pathname === href;
          return (
            <li key={c.id}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={
                  "flex items-baseline justify-between gap-2 rounded-md px-3 py-2 text-sm " +
                  (active
                    ? "bg-white font-medium shadow-sm dark:bg-zinc-800"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900")
                }
              >
                <span className="truncate">{c.title}</span>
                <span className="shrink-0 text-xs text-zinc-400">
                  {dateFormat.format(new Date(c.updatedAt))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
