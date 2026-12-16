"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/org/ids";
import { NO_PERMISSION_MESSAGE, toJapaneseDbMessage } from "@/lib/db-errors";
import { chunkText } from "@/lib/documents/chunk";
import { ExtractionError, extractText } from "@/lib/documents/extract";
import {
  MAX_DOCUMENT_BYTES,
  mimeTypeForFilename,
  type DocumentMimeType,
} from "@/lib/documents/file-types";

const BUCKET = "company-documents";

export type UploadTicket =
  | { ok: true; documentId: string; storagePath: string; version: number; mimeType: DocumentMimeType }
  | { ok: false; message: string };

export type DocResult = { ok: boolean; message?: string };

async function authed(...ids: string[]) {
  if (!ids.every(isUuid)) throw new Error("invalid id");
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  return supabase;
}

function documentDbMessage(message: string | undefined, fallback: string): string {
  if (message?.includes("unsupported file type")) return "対応していないファイル形式です（PDF・DOCX・TXT・CSV のみ）。";
  if (message?.includes("file too large")) return "ファイルが大きすぎます（10MB まで）。";
  if (message?.includes("being processed")) return "この資料は読み取り中です。完了してから操作してください。";
  if (message?.includes("version changed")) return "資料が別の操作で更新されました。画面を再読み込みしてください。";
  if (message?.includes("document not found")) return "資料が見つかりません。";
  return fallback;
}

function validateFile(filename: string, size: number): { mimeType?: DocumentMimeType; message?: string } {
  const mimeType = mimeTypeForFilename(filename);
  if (!mimeType) return { message: "対応していないファイル形式です（PDF・DOCX・TXT・CSV のみ）。" };
  if (!Number.isInteger(size) || size < 1) return { message: "空のファイルはアップロードできません。" };
  if (size > MAX_DOCUMENT_BYTES) return { message: "ファイルが大きすぎます（10MB まで）。" };
  if (filename.length > 255) return { message: "ファイル名が長すぎます。" };
  return { mimeType };
}

// ---------------------------------------------------------------------
// 1. 資料の登録（アップロード前）: 保存先のパスを受け取る
// ---------------------------------------------------------------------
export async function registerDocument(
  orgId: string,
  input: { title: string; filename: string; size: number },
): Promise<UploadTicket> {
  const supabase = await authed(orgId);
  const { mimeType, message } = validateFile(input.filename, input.size);
  if (!mimeType) return { ok: false, message: message! };

  const { data, error } = await supabase
    .rpc("create_document", {
      p_org: orgId,
      p_title: input.title.trim().slice(0, 200),
      p_filename: input.filename,
      p_mime: mimeType,
      p_size: input.size,
    })
    .single<{ id: string; storage_path: string }>();

  if (error || !data) {
    return { ok: false, message: documentDbMessage(error?.message, toJapaneseDbMessage(error, "create_document")) };
  }
  return { ok: true, documentId: data.id, storagePath: data.storage_path, version: 1, mimeType };
}

// ---------------------------------------------------------------------
// 1'. 資料の差し替え（アップロード前）: 古い版の本文とファイルを削除し、新しい保存先を受け取る
// ---------------------------------------------------------------------
export async function registerReplacement(
  documentId: string,
  input: { filename: string; size: number },
): Promise<UploadTicket> {
  const supabase = await authed(documentId);
  const { mimeType, message } = validateFile(input.filename, input.size);
  if (!mimeType) return { ok: false, message: message! };

  const { data, error } = await supabase
    .rpc("start_document_replace", {
      p_doc: documentId,
      p_filename: input.filename,
      p_mime: mimeType,
      p_size: input.size,
    })
    .single<{ storage_path: string; previous_storage_path: string; version: number }>();

  if (error || !data) {
    return { ok: false, message: documentDbMessage(error?.message, toJapaneseDbMessage(error, "start_document_replace")) };
  }

  // 古い版のファイルは使われなくなったので削除する（失敗しても本文は既に削除済み）
  const { error: removeError } = await supabase.storage.from(BUCKET).remove([data.previous_storage_path]);
  if (removeError) console.error("[documents] failed to remove old version", removeError.message);

  return { ok: true, documentId, storagePath: data.storage_path, version: data.version, mimeType };
}

// ---------------------------------------------------------------------
// 2. 読み取り（アップロード完了後）: 本文を取り出して分割し、保存する
// ---------------------------------------------------------------------
export async function processDocument(documentId: string, version: number): Promise<DocResult> {
  const supabase = await authed(documentId);

  const { data: storagePath, error: beginError } = await supabase.rpc("begin_document_processing", {
    p_doc: documentId,
    p_version: version,
  });
  if (beginError || typeof storagePath !== "string") {
    return {
      ok: false,
      message: documentDbMessage(beginError?.message, toJapaneseDbMessage(beginError, "begin_document_processing")),
    };
  }

  const fail = async (message: string): Promise<DocResult> => {
    await supabase.rpc("fail_document_processing", { p_doc: documentId, p_version: version, p_message: message });
    refresh();
    return { ok: false, message };
  };

  const mimeType = mimeTypeForFilename(storagePath);
  if (!mimeType) return fail("対応していないファイル形式です。");

  const { data: blob, error: downloadError } = await supabase.storage.from(BUCKET).download(storagePath);
  if (downloadError || !blob) {
    console.error("[documents] download failed", downloadError?.message);
    return fail("ファイルが見つかりません。もう一度アップロードしてください。");
  }

  let chunks: string[];
  try {
    const text = await extractText(new Uint8Array(await blob.arrayBuffer()), mimeType);
    chunks = chunkText(text);
  } catch (e) {
    if (!(e instanceof ExtractionError)) console.error("[documents] extraction crashed", e);
    return fail(e instanceof ExtractionError ? e.message : "読み取り中にエラーが発生しました。");
  }
  if (chunks.length === 0) return fail("ファイルに文字が含まれていません。");
  if (chunks.length > 2000) return fail("文字数が多すぎます。資料を分割してアップロードしてください。");

  const { error: completeError } = await supabase.rpc("complete_document_processing", {
    p_doc: documentId,
    p_version: version,
    p_chunks: chunks,
  });
  if (completeError) {
    console.error("[documents] complete failed", completeError.message);
    return fail("本文の保存に失敗しました。もう一度お試しください。");
  }

  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// 削除（企業管理者のみ。RLS で判定）
// ---------------------------------------------------------------------
export async function deleteDocument(documentId: string): Promise<DocResult> {
  const supabase = await authed(documentId);
  const { data, error } = await supabase
    .from("company_documents")
    .delete()
    .eq("id", documentId)
    .select("storage_path");
  if (error) return { ok: false, message: toJapaneseDbMessage(error, "delete_document") };
  if (!data?.length) return { ok: false, message: NO_PERMISSION_MESSAGE };

  // 資料の記録を消した後にファイルを削除（本文は DB の仕組みで同時に削除済み）
  const { error: removeError } = await supabase.storage
    .from(BUCKET)
    .remove(data.map((d) => d.storage_path as string));
  if (removeError) console.error("[documents] failed to remove file", removeError.message);

  refresh();
  return { ok: true };
}
