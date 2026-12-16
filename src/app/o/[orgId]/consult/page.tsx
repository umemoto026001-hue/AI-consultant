import type { Metadata } from "next";
import { requireOrganization } from "@/lib/org/queries";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "AI経営相談 | AI Management Partner" };

export default async function ConsultPage({ params }: PageProps<"/o/[orgId]/consult">) {
  const { orgId } = await params;
  await requireOrganization(orgId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="AI経営相談" description="企業の情報を踏まえて、AIと経営の相談ができます。" />
      <ComingSoon phase="Phase 3" items={["AIとのチャット形式の相談", "企業情報・資料を参照した回答（参照した情報も確認可能）", "相談履歴の保存", "提案の採用・却下・タスクへの登録"]} />
    </div>
  );
}
