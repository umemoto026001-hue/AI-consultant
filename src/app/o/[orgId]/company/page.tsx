import type { Metadata } from "next";
import { requireOrganization } from "@/lib/org/queries";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "企業情報 | AI Management Partner" };

export default async function CompanyPage({ params }: PageProps<"/o/[orgId]/company">) {
  const { orgId } = await params;
  await requireOrganization(orgId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="企業情報" description="AIが企業を理解するための情報を登録します。" />
      <ComingSoon phase="Phase 2" items={["基本情報・創業背景・経営理念・経営者の価値観", "事業計画・市場情報・中長期計画・経営目標", "資料のアップロード（PDF・DOCX・TXT・CSV）と処理状況の確認"]} />
    </div>
  );
}
