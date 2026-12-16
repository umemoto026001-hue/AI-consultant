import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization } from "@/lib/org/queries";
import { isUuid } from "@/lib/org/ids";
import type { ConsultSource } from "@/lib/ai/types";
import { ChatPanel, type ChatMessage } from "../chat-panel";
import { ConversationActions } from "./conversation-actions";

export const metadata: Metadata = { title: "AI経営相談 | AI Management Partner" };

export default function ConversationPage({
  params,
}: PageProps<"/o/[orgId]/consult/[conversationId]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
      <Conversation params={params} />
    </Suspense>
  );
}

async function Conversation({
  params,
}: {
  params: Promise<{ orgId: string; conversationId: string }>;
}) {
  const { orgId, conversationId } = await params;
  const org = await requireOrganization(orgId);
  if (!isUuid(conversationId)) notFound();
  const supabase = await createClient();

  // RLS（本人の相談のみ）と企業IDの両方で絞り込む
  const { data: conv } = await supabase
    .from("conversations")
    .select("id, title")
    .eq("id", conversationId)
    .eq("organization_id", org.id)
    .maybeSingle();
  if (!conv) notFound();

  const { data: rows } = await supabase
    .from("conversation_messages")
    .select("id, role, content, status, sources")
    .eq("conversation_id", conv.id)
    .order("created_at", { ascending: true });

  const messages: ChatMessage[] = (rows ?? []).map((m) => ({
    id: m.id as string,
    role: m.role as "user" | "assistant",
    content: m.content as string,
    status: m.status as "ok" | "error",
    sources: (m.sources ?? []) as ConsultSource[],
  }));

  return (
    <div className="flex flex-col gap-4">
      <ConversationActions orgId={org.id} conversationId={conv.id as string} title={conv.title as string} />
      <ChatPanel
        key={conv.id as string}
        orgId={org.id}
        conversationId={conv.id as string}
        initialMessages={messages}
      />
    </div>
  );
}
