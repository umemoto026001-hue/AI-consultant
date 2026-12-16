import type { Metadata } from "next";
import { requireOrganization } from "@/lib/org/queries";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "タスク | AI Management Partner" };

export default async function TasksPage({ params }: PageProps<"/o/[orgId]/tasks">) {
  const { orgId } = await params;
  await requireOrganization(orgId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="タスク" description="AIの提案から生まれた施策の進捗を管理します。" />
      <ComingSoon phase="Phase 5" items={["承認した施策のタスク化（担当者・期限・優先度）", "進捗状況と実施結果の記録", "期限が近いタスクの表示"]} />
    </div>
  );
}
