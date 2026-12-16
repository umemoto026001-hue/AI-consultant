"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  deleteDocument,
  processDocument,
  registerDocument,
  registerReplacement,
  type UploadTicket,
} from "@/app/actions/documents";
import { ACCEPT_ATTRIBUTE, MAX_DOCUMENT_BYTES, mimeTypeForFilename } from "@/lib/documents/file-types";
import { FormMessage } from "@/components/form";

const BUCKET = "company-documents";

/** ブラウザから直接ファイル置き場へアップロードし、その後サーバーで読み取る */
async function uploadAndProcess(
  file: File,
  getTicket: () => Promise<UploadTicket>,
  onStep: (text: string) => void,
): Promise<{ ok: boolean; message?: string }> {
  if (!mimeTypeForFilename(file.name)) {
    return { ok: false, message: "対応していないファイル形式です（PDF・DOCX・TXT・CSV のみ）。" };
  }
  if (file.size > MAX_DOCUMENT_BYTES) return { ok: false, message: "ファイルが大きすぎます（10MB まで）。" };

  onStep("登録しています…");
  const ticket = await getTicket();
  if (!ticket.ok) return ticket;

  onStep("アップロードしています…");
  const supabase = createClient();
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(ticket.storagePath, file, { contentType: ticket.mimeType, upsert: false });
  if (error) {
    console.error(error);
    return { ok: false, message: "アップロードに失敗しました。通信環境を確認して、もう一度お試しください。" };
  }

  onStep("本文を読み取っています…（大きな資料は1分ほどかかります）");
  return processDocument(ticket.documentId, ticket.version);
}

export function UploadForm({ orgId }: { orgId: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<string>();
  const [result, setResult] = useState<{ ok: boolean; message?: string }>();
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) return;
        setResult(undefined);
        startTransition(async () => {
          const r = await uploadAndProcess(
            file,
            () => registerDocument(orgId, { title, filename: file.name, size: file.size }),
            setStep,
          );
          setStep(undefined);
          setResult(r.ok ? { ok: true, message: `「${title || file.name}」を登録しました。` } : r);
          if (r.ok) {
            setTitle("");
            setFile(null);
            if (fileRef.current) fileRef.current.value = "";
          }
          router.refresh();
        });
      }}
    >
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) setFile(dropped);
        }}
        className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-500 dark:border-zinc-700"
      >
        <p>{file ? `選択中：${file.name}` : "ここにファイルをドラッグ＆ドロップ、または"}</p>
        <label className="cursor-pointer rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
          ファイルを選ぶ
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={200}
        placeholder="資料名（省略するとファイル名になります）"
        className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!file || pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900"
        >
          アップロード
        </button>
        {step ? <span className="text-sm text-zinc-500">{step}</span> : null}
      </div>
      <FormMessage message={result?.message} ok={result?.ok} />
    </form>
  );
}

const smallButton =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

export function DocumentActions({
  documentId,
  version,
  status,
  canDelete,
}: {
  documentId: string;
  version: number;
  status: "uploaded" | "processing" | "ready" | "failed";
  canDelete: boolean;
}) {
  const router = useRouter();
  const replaceRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<string>();
  const [error, setError] = useState<string>();

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      setError(undefined);
      const r = await fn();
      setStep(undefined);
      if (!r.ok) setError(r.message);
      router.refresh();
    });

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        {status === "failed" || status === "uploaded" ? (
          <button type="button" disabled={pending} className={smallButton} onClick={() => run(() => processDocument(documentId, version))}>
            再読み取り
          </button>
        ) : null}
        <button
          type="button"
          disabled={pending || status === "processing"}
          className={smallButton}
          onClick={() => replaceRef.current?.click()}
        >
          差し替え
        </button>
        <input
          ref={replaceRef}
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!confirm(`「${file.name}」で差し替えますか？古い版の内容は削除されます。`)) return;
            run(() =>
              uploadAndProcess(
                file,
                () => registerReplacement(documentId, { filename: file.name, size: file.size }),
                setStep,
              ),
            );
          }}
        />
        {canDelete ? (
          <button
            type="button"
            disabled={pending}
            className={smallButton}
            onClick={() => {
              if (confirm("この資料を削除しますか？AIも参照できなくなります。")) run(() => deleteDocument(documentId));
            }}
          >
            削除
          </button>
        ) : null}
      </div>
      {step ? <p className="text-xs text-zinc-500">{step}</p> : null}
      {error ? <p role="alert" className="max-w-xs text-right text-xs text-red-700 dark:text-red-300">{error}</p> : null}
    </div>
  );
}
