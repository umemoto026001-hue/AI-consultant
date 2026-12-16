import { describe, expect, it } from "vitest";
import { Document, Packer, Paragraph } from "docx";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { CHUNK_SIZE, OVERLAP, chunkText, normalizeText } from "@/lib/documents/chunk";
import {
  ExtractionError,
  csvToText,
  decodeText,
  extractText,
  parseCsv,
} from "@/lib/documents/extract";
import { mimeTypeForFilename } from "@/lib/documents/file-types";

describe("ファイル形式の判定", () => {
  it("拡張子から MIME タイプを決める（大文字も可）", () => {
    expect(mimeTypeForFilename("事業計画.PDF")).toBe("application/pdf");
    expect(mimeTypeForFilename("a.docx")).toContain("wordprocessingml");
    expect(mimeTypeForFilename("a.csv")).toBe("text/csv");
  });
  it("対応していない形式は null", () => {
    expect(mimeTypeForFilename("a.exe")).toBeNull();
    expect(mimeTypeForFilename("a.doc")).toBeNull();
    expect(mimeTypeForFilename("noext")).toBeNull();
  });
});

describe("文字コード", () => {
  it("UTF-8（BOM あり・なし）を読める", () => {
    const utf8 = new TextEncoder().encode("売上計画");
    expect(decodeText(utf8)).toBe("売上計画");
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]))).toBe("売上計画");
  });
  it("Shift_JIS（Windows の日本語ファイル）を読める", () => {
    // 「売上」の Shift_JIS
    const sjis = new Uint8Array([0x94, 0x84, 0x8f, 0xe3]);
    expect(decodeText(sjis)).toBe("売上");
  });
});

describe("CSV", () => {
  it("引用符・カンマ・改行を含むセルを解析できる", () => {
    expect(parseCsv('a,b\n"x,1","y\n2"\r\n')).toEqual([
      ["a", "b"],
      ["x,1", "y\n2"],
    ]);
  });
  it("「列名: 値」の形に整える", () => {
    expect(csvToText("月,売上\n4月,100\n5月,120\n")).toBe("月: 4月 | 売上: 100\n月: 5月 | 売上: 120");
  });
});

describe("本文の分割", () => {
  it("空の本文は断片なし", () => {
    expect(chunkText("   \n\n ")).toEqual([]);
  });
  it("短い本文は1断片", () => {
    expect(chunkText("ミッション\n\nビジョン")).toEqual(["ミッション\n\nビジョン"]);
  });
  it("長い本文は上限以内の断片に分かれ、境目は前の断片の末尾と重なる", () => {
    const paragraphs = Array.from({ length: 30 }, (_, i) => `第${i}段落。` + "あ".repeat(100));
    const chunks = chunkText(paragraphs.join("\n\n"));
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CHUNK_SIZE + OVERLAP + 50);
    // 2つ目の断片の先頭は、1つ目の断片の末尾（重なり部分）で始まる
    expect(chunks[1].startsWith(chunks[0].slice(-OVERLAP))).toBe(true);
    // すべての段落がどこかの断片に含まれている（取りこぼしがない）
    for (const p of paragraphs) expect(chunks.some((c) => c.includes(p))).toBe(true);
  });
  it("改行のない非常に長い文章も上限以内に分ける", () => {
    const chunks = chunkText("い".repeat(5000));
    expect(chunks.join("").replace(/\n/g, "").length).toBeGreaterThanOrEqual(5000);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CHUNK_SIZE + OVERLAP + 50);
  });
  it("余分な空白・空行を整える", () => {
    expect(normalizeText("a  b \r\n\r\n\r\n\r\nc\u0000")).toBe("a b\n\nc");
  });
});

describe("本文の読み取り", () => {
  it("PDF から文字を読み取れる", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage().drawText("Business plan: revenue target 30M yen", { x: 50, y: 700, font, size: 14 });
    const bytes = await pdf.save();
    const text = await extractText(bytes, "application/pdf");
    expect(text).toContain("revenue target");
  });

  it("文字のない PDF（スキャン画像など）は理由つきで失敗する", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const bytes = await pdf.save();
    await expect(extractText(bytes, "application/pdf")).rejects.toThrow(/スキャン/);
  });

  it("DOCX から日本語の本文を読み取れる", async () => {
    const doc = new Document({
      sections: [{ children: [new Paragraph("経営理念"), new Paragraph("学びを一本の道に。")] }],
    });
    const bytes = new Uint8Array(await Packer.toBuffer(doc));
    const text = await extractText(
      bytes,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(text).toContain("経営理念");
    expect(text).toContain("学びを一本の道に。");
  });

  it("壊れたファイルは理由つきで失敗する", async () => {
    const broken = new TextEncoder().encode("this is not a pdf");
    await expect(extractText(broken, "application/pdf")).rejects.toBeInstanceOf(ExtractionError);
  });

  it("CSV・TXT を読み取れる", async () => {
    expect(await extractText(new TextEncoder().encode("月,問い合わせ\n4月,12"), "text/csv")).toBe(
      "月: 4月 | 問い合わせ: 12",
    );
    expect(await extractText(new TextEncoder().encode("メモ"), "text/plain")).toBe("メモ");
  });
});
