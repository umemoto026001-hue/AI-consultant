import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SubTabs } from "@/components/sub-tabs";
import { requireOrganization } from "@/lib/org/queries";

export default function CompanyLayout({ children, params }: LayoutProps<"/o/[orgId]/company">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="企業情報"
        description="AIが企業を理解するための情報です。詳しく書くほど、AIの提案が企業に合ったものになります。"
      />
      <Suspense fallback={null}>
        <CompanyTabs params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function CompanyTabs({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const base = `/o/${org.id}/company`;
  return (
    <SubTabs
      items={[
        { href: base, label: "プロフィール", exact: true },
        { href: `${base}/goals`, label: "経営目標" },
        { href: `${base}/documents`, label: "資料" },
      ]}
    />
  );
}
