import type { Metadata } from "next";
import { requireOrganization } from "@/lib/org/queries";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "経営履歴 | AI Management Partner" };

export default async function HistoryPage({ params }: PageProps<"/o/[orgId]/history">) {
  const { orgId } = await params;
  await requireOrganization(orgId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="経営履歴" description="意思決定と施策の結果を振り返ります。" />
      <ComingSoon phase="Phase 5" items={["AIの提案と経営者の判断（採用・不採用の理由）", "実施した施策と結果・得られた学び", "過去の判断を踏まえたAIの提案"]} />
    </div>
  );
}
