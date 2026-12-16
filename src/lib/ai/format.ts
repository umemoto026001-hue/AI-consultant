import type { SearchHit } from "./types";

/** 資料の抜粋を AI に渡す形に整える（中身の記号で枠が壊れないようにする） */
function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function formatSearchResults(query: string, hits: SearchHit[]): string {
  if (hits.length === 0) {
    return `「${query}」を含む部分は見つかりませんでした。語を減らすか、言い換えて探してください。`;
  }
  const items = hits
    .map(
      (h) =>
        `<excerpt document="${escapeXml(h.documentTitle)}" part="${h.chunkIndex + 1}">\n` +
        `${escapeXml(h.content)}\n</excerpt>`,
    )
    .join("\n");
  return `<search_results query="${escapeXml(query)}">\n${items}\n</search_results>`;
}
