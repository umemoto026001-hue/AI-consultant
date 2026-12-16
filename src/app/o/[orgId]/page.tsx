import Link from "next/link";
import { requireOrganization } from "@/lib/org/queries";
import { ROLE_LABEL } from "@/lib/org/types";

/** 要件 6-1 のホーム画面の項目。数値やタスクは今後の Phase で表示する */
const METRICS = [
  { label: "今月の売上", phase: "Phase 4" },
  { label: "今月の利益", phase: "Phase 4" },
  { label: "問い合わせ数", phase: "Phase 4" },
  { label: "目標達成状況", phase: "Phase 4" },
];

const PANELS = [
  { label: "AIからの経営提案", phase: "Phase 6", path: "/consult" },
  { label: "重要な経営課題", phase: "Phase 4", path: "/analytics" },
  { label: "進行中のタスク", phase: "Phase 5", path: "/tasks" },
  { label: "期限が近いタスク", phase: "Phase 5", path: "/tasks" },
];

export default async function OrgHomePage({ params }: PageProps<"/o/[orgId]">) {
  const { orgId } = await params;
  // レイアウトとは別に、ページでも必ず所属を確認する
  const org = await requireOrganization(orgId);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{org.name}</h1>
        <p className="mt-1 text-sm text-zinc-500">あなたの権限：{ROLE_LABEL[org.role]}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {METRICS.map((m) => (
          <div key={m.label} className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <p className="text-xs text-zinc-500">{m.label}</p>
            <p className="mt-2 text-2xl font-semibold text-zinc-300 dark:text-zinc-700">—</p>
            <p className="mt-1 text-xs text-zinc-400">{m.phase} で表示</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {PANELS.map((p) => (
          <Link
            key={p.label}
            href={`/o/${org.id}${p.path}`}
            className="rounded-xl border border-zinc-200 bg-white p-5 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950"
          >
            <p className="text-sm font-medium">{p.label}</p>
            <p className="mt-2 text-sm text-zinc-500">まだありません（{p.phase} で表示）</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
