"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 画面内のタブ（例：企業情報のプロフィール／経営目標／資料） */
export function SubTabs({ items }: { items: { href: string; label: string; exact?: boolean }[] }) {
  const pathname = usePathname();
  return (
    <div role="tablist" className="flex gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            role="tab"
            aria-selected={active}
            className={
              "flex-1 rounded-md px-3 py-1.5 text-center text-sm " +
              (active
                ? "bg-white font-medium text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100")
            }
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
