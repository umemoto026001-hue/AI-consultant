import { requireOrganization } from "@/lib/org/queries";
import { ROLE_LABEL } from "@/lib/org/types";

export default async function OrgHomePage({ params }: PageProps<"/o/[orgId]">) {
  const { orgId } = await params;
  // レイアウトとは別に、ページでも必ず所属を確認する
  const org = await requireOrganization(orgId);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-zinc-500">ホーム</p>
        <h1 className="text-2xl font-semibold tracking-tight">{org.name}</h1>
        <p className="mt-1 text-sm text-zinc-500">あなたの権限：{ROLE_LABEL[org.role]}</p>
      </div>
      <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-sm leading-6 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
        経営状況のダッシュボード（売上・KPI・タスク・AIからの提案）は今後のステップで追加します。
      </div>
    </div>
  );
}
