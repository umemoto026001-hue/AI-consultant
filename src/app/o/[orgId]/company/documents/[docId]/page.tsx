import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization } from "@/lib/org/queries";
import { isUuid } from "@/lib/org/ids";

export const metadata: Metadata = { title: "資料の本文 | AI Management Partner" };

export default async function DocumentDetailPage({
  params,
}: PageProps<"/o/[orgId]/company/documents/[docId]">) {
  const { orgId, docId } = await params;
  const org = await requireOrganization(orgId);
  if (!isUuid(docId)) notFound();
  const supabase = await createClient();

  // RLS と企業IDの両方で絞り込む（URL の企業と資料の企業が一致しない場合は表示しない）
  const { data: doc } = await supabase
    .from("company_documents")
    .select("id, title, original_filename, version, status, char_count")
    .eq("id", docId)
    .eq("organization_id", org.id)
    .maybeSingle();
  if (!doc) notFound();

  const { data: chunks } = await supabase
    .from("document_chunks")
    .select("chunk_index, content")
    .eq("document_id", doc.id)
    .eq("organization_id", org.id)
    .order("chunk_index", { ascending: true });

  return (
    <div className="flex flex-col gap-4">
      <Link href={`/o/${org.id}/company/documents`} className="text-sm text-zinc-500 hover:underline">
        ← 資料一覧に戻る
      </Link>
      <div>
        <h2 className="text-lg font-semibold">{doc.title as string}</h2>
        <p className="text-xs text-zinc-500">
          {doc.original_filename as string}・第{doc.version as number}版
          {doc.char_count != null ? `・${(doc.char_count as number).toLocaleString()}文字` : ""}
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          AIが参照する本文です。読み取りで文字が崩れている場合は、元のファイルを確認して差し替えてください。
        </p>
      </div>
      {chunks?.length ? (
        <ol className="flex flex-col gap-3">
          {chunks.map((c) => (
            <li
              key={c.chunk_index as number}
              id={`chunk-${c.chunk_index}`}
              className="scroll-mt-24 rounded-lg border border-zinc-200 bg-white p-4 target:border-amber-400 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <p className="mb-2 text-xs text-zinc-400">断片 {(c.chunk_index as number) + 1}</p>
              <p className="whitespace-pre-wrap text-sm leading-7">{c.content as string}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-zinc-500">本文はまだありません（{doc.status === "failed" ? "読み取りに失敗しました" : "読み取り前です"}）。</p>
      )}
    </div>
  );
}
