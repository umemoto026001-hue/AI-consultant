import { Suspense } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization } from "@/lib/org/queries";
import { ConversationList } from "./conversation-list";

export default function ConsultLayout({ children, params }: LayoutProps<"/o/[orgId]/consult">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="AI経営相談"
        description="登録した企業情報・経営目標・資料を踏まえて、AIが相談に答えます。相談の内容は、あなた本人だけが見られます。"
      />
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="flex flex-col gap-3">
          <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
            <Sidebar params={params} />
          </Suspense>
        </aside>
        <section className="min-w-0">{children}</section>
      </div>
    </div>
  );
}

async function Sidebar({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const supabase = await createClient();

  const [{ data: conversations }, { data: usage }] = await Promise.all([
    // RLS により、自分の相談だけが返る
    supabase
      .from("conversations")
      .select("id, title, updated_at")
      .eq("organization_id", org.id)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase.rpc("get_ai_usage", { p_org: org.id }).maybeSingle(),
  ]);
  const u = usage as { used: number; monthly_limit: number } | null;

  return (
    <>
      <Link
        href={`/o/${org.id}/consult`}
        className="rounded-md bg-zinc-900 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        ＋ 新しい相談
      </Link>
      {u ? (
        <p className="text-xs text-zinc-500">
          今月の相談回数（企業全体）：{u.used} / {u.monthly_limit} 回
        </p>
      ) : null}
      <ConversationList
        orgId={org.id}
        items={(conversations ?? []).map((c) => ({
          id: c.id as string,
          title: c.title as string,
          updatedAt: c.updated_at as string,
        }))}
      />
    </>
  );
}
