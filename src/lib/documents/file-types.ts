/**
 * アップロードできるファイルの種類と上限（画面・サーバーで共通）。
 * DB 側（create_document）とファイル置き場（bucket）でも同じ制限をかけている。
 */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10MB

export const DOCUMENT_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  csv: "text/csv",
} as const;

export type DocumentExtension = keyof typeof DOCUMENT_TYPES;
export type DocumentMimeType = (typeof DOCUMENT_TYPES)[DocumentExtension];

export const ACCEPT_ATTRIBUTE = Object.keys(DOCUMENT_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

/** ファイル名の拡張子から MIME タイプを決める（ブラウザ任せにしない） */
export function mimeTypeForFilename(filename: string): DocumentMimeType | null {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return (DOCUMENT_TYPES as Record<string, DocumentMimeType>)[ext] ?? null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
