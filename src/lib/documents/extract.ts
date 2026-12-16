import type { DocumentMimeType } from "./file-types";

/** 読み取りに失敗したときの、利用者向けの理由 */
export class ExtractionError extends Error {}

/** これ以上長い本文は扱わない（およそ 2,000断片 × 800文字 の範囲に収める） */
export const MAX_EXTRACTED_CHARS = 1_500_000;

/**
 * テキストファイルの文字コードを判定して読む。
 * Windows の Excel やメモ帳で作った日本語ファイル（Shift_JIS）にも対応する。
 */
export function decodeText(bytes: Uint8Array): string {
  // 先頭の BOM（UTF-8 の目印）は取り除く
  const body =
    bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    return new TextDecoder("shift_jis").decode(body);
  }
}

async function extractPdf(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [text]).join("\n\n");
}

async function extractDocx(bytes: Uint8Array): Promise<string> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return value;
}

/** CSV は「列名: 値」の形の行に整え、AI と検索が読みやすいようにする */
export function csvToText(csv: string): string {
  const rows = parseCsv(csv).filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length === 0) return "";
  const [header, ...body] = rows;
  if (body.length === 0) return header.join(" | ");
  return body
    .map((row) =>
      row
        .map((cell, i) => `${header[i]?.trim() || `列${i + 1}`}: ${cell.trim()}`)
        .join(" | "),
    )
    .join("\n");
}

/** ダブルクォート（"）で囲まれたカンマ・改行にも対応した簡易 CSV 解析 */
export function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"' && csv[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && csv[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** ファイルの種類に応じて本文を取り出す */
export async function extractText(bytes: Uint8Array, mimeType: DocumentMimeType): Promise<string> {
  let text: string;
  try {
    switch (mimeType) {
      case "application/pdf":
        text = await extractPdf(bytes);
        break;
      case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        text = await extractDocx(bytes);
        break;
      case "text/csv":
        text = csvToText(decodeText(bytes));
        break;
      case "text/plain":
        text = decodeText(bytes);
        break;
      default:
        throw new ExtractionError("対応していないファイル形式です。");
    }
  } catch (e) {
    if (e instanceof ExtractionError) throw e;
    throw new ExtractionError(
      "ファイルを読み取れませんでした。ファイルが壊れているか、パスワードで保護されている可能性があります。",
    );
  }

  if (!text.replace(/\s/g, "")) {
    throw new ExtractionError(
      mimeType === "application/pdf"
        ? "文字を読み取れませんでした。紙をスキャンした画像だけの PDF には、現在対応していません。"
        : "ファイルに文字が含まれていません。",
    );
  }
  if (text.length > MAX_EXTRACTED_CHARS) {
    throw new ExtractionError("文字数が多すぎます。資料を分割してアップロードしてください。");
  }
  return text;
}
