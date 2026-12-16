import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOrganization } from "@/lib/org/queries";
import { ChatPanel } from "./chat-panel";

export const metadata: Metadata = { title: "AI経営相談 | AI Management Partner" };

export default function ConsultPage({ params }: PageProps<"/o/[orgId]/consult">) {
  return (
    <Suspense fallback={null}>
      <NewConsultation params={params} />
    </Suspense>
  );
}

async function NewConsultation({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  return <ChatPanel orgId={org.id} conversationId={null} initialMessages={[]} />;
}
