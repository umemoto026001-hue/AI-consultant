import type { Metadata } from "next";
import { requireOrganization } from "@/lib/org/queries";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "経営分析 | AI Management Partner" };

export default async function AnalyticsPage({ params }: PageProps<"/o/[orgId]/analytics">) {
  const { orgId } = await params;
  await requireOrganization(orgId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="経営分析" description="経営数値・KPIの推移を確認します。" />
      <ComingSoon phase="Phase 4" items={["KPIの定義（独自のKPIも作成可能）と目標値の設定", "月次実績の登録・推移グラフ・前月比／前年同月比", "AIによる数値分析と課題の発見"]} />
    </div>
  );
}
