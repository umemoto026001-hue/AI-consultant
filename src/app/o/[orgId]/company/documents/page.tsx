import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization } from "@/lib/org/queries";
import { formatBytes } from "@/lib/documents/file-types";
import { DocumentActions, UploadForm } from "./document-forms";

export const metadata: Metadata = { title: "資料 | AI Management Partner" };

type DocRow = {
  id: string;
  title: string;
  original_filename: string;
  size_bytes: number;
  version: number;
  status: "uploaded" | "processing" | "ready" | "failed";
  error_message: string | null;
  char_count: number | null;
  updated_at: string;
};

const STATUS: Record<DocRow["status"], { label: string; className: string }> = {
  uploaded: { label: "受付", className: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" },
  processing: { label: "読み取り中", className: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200" },
  ready: { label: "検索可能", className: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  failed: { label: "失敗", className: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200" },
};

const dateFmt = (iso: string) =>
  new Date(iso).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" });

export default async function DocumentsPage({
  params,
  searchParams,
}: PageProps<"/o/[orgId]/company/documents">) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const q = (await searchParams).q;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const supabase = await createClient();

  const { data } = await supabase
    .from("company_documents")
    .select("id, title, original_filename, size_bytes, version, status, error_message, char_count, updated_at")
    .eq("organization_id", org.id)
    .order("created_at", { ascending: false });
  const docs = (data ?? []) as DocRow[];

  const { data: hits } = query
    ? await supabase.rpc("search_document_chunks", { p_org: org.id, p_query: query, p_limit: 20 })
    : { data: null };
  const results = (hits ?? []) as {
    chunk_id: string;
    document_id: string;
    document_title: string;
    chunk_index: number;
    content: string;
  }[];

  const base = `/o/${org.id}/company/documents`;

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="mb-1 text-sm font-semibold">資料をアップロード</h2>
        <p className="mb-4 text-xs leading-5 text-zinc-500">
          事業計画書・会社案内・議事録などを登録すると、AIが内容を参照できるようになります。
          PDF・DOCX・TXT・CSV（1ファイル10MBまで）。スキャンした画像だけの PDF は読み取れません。
        </p>
        <UploadForm orgId={org.id} />
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <form action={base} className="flex gap-2">
          <input
            name="q"
            defaultValue={query}
            placeholder="資料の本文をキーワードで検索（空白で区切ると、すべてを含むものを検索）"
            className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button type="submit" className="rounded-md bg-zinc-900 px-4 text-sm font-medium text-white dark:bg-zinc-50 dark:text-zinc-900">
            検索
          </button>
          {query ? (
            <Link href={base} className="self-center text-sm text-zinc-500 hover:underline">クリア</Link>
          ) : null}
        </form>
        {query ? (
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-xs text-zinc-500">「{query}」の検索結果：{results.length}件{results.length === 20 ? "（上位20件）" : ""}</p>
            {results.map((r) => (
              <Link
                key={r.chunk_id}
                href={`${base}/${r.document_id}#chunk-${r.chunk_index}`}
                className="rounded-md border border-zinc-200 p-3 hover:border-zinc-400 dark:border-zinc-800"
              >
                <p className="text-xs font-medium text-zinc-500">{r.document_title}（断片 {r.chunk_index + 1}）</p>
                <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm">
                  <Highlight text={r.content} query={query} />
                </p>
              </Link>
            ))}
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="border-b border-zinc-100 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
          登録済みの資料（{docs.length}件）
        </h2>
        {docs.length === 0 ? (
          <p className="px-5 py-4 text-sm text-zinc-500">まだ資料がありません。</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`${base}/${d.id}`} className="truncate text-sm font-medium hover:underline">
                      {d.title}
                    </Link>
                    <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS[d.status].className}`}>
                      {STATUS[d.status].label}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    {d.original_filename}・{formatBytes(d.size_bytes)}・第{d.version}版・{dateFmt(d.updated_at)}
                    {d.char_count != null ? `・${d.char_count.toLocaleString()}文字` : ""}
                  </p>
                  {d.status === "failed" && d.error_message ? (
                    <p className="mt-1 text-xs text-red-700 dark:text-red-300">{d.error_message}</p>
                  ) : null}
                </div>
                <DocumentActions
                  documentId={d.id}
                  version={d.version}
                  status={d.status}
                  canDelete={org.role === "admin"}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** 検索語を強調表示する */
function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query.split(/[\s　]+/).filter(Boolean);
  if (terms.length === 0) return <>{text}</>;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = text.split(new RegExp(`(${escaped.join("|")})`, "gi"));
  return (
    <>
      {parts.map((part, i) =>
        terms.some((t) => t.toLowerCase() === part.toLowerCase()) ? (
          <mark key={i} className="rounded bg-yellow-100 px-0.5 dark:bg-yellow-900">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}
