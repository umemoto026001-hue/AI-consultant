/**
 * 資料の本文を、AI と検索で扱いやすい大きさの断片に分ける。
 *
 * - 段落（空行）の区切りを優先し、1断片はおよそ CHUNK_SIZE 文字まで。
 * - 断片の境目で文脈が切れないよう、前の断片の末尾 OVERLAP 文字を次の先頭に重ねる。
 * - 1段落が長すぎる場合は、句点（。．！？）や改行で切り、それでも長ければ文字数で切る。
 */
export const CHUNK_SIZE = 800;
export const OVERLAP = 100;
/** DB 側の 1断片の上限（4000文字）より十分小さいこと */
const HARD_LIMIT = CHUNK_SIZE + OVERLAP + 50;

export function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t ]+\n/g, "\n") // 行末の空白
    .replace(/\n{3,}/g, "\n\n") // 3行以上の空行
    .replace(/[ \t ]{2,}/g, " ")
    .trim();
}

function splitLongParagraph(paragraph: string): string[] {
  if (paragraph.length <= CHUNK_SIZE) return [paragraph];
  // 文の終わりで区切る（区切り文字は前の文に残す）
  const sentences = paragraph.split(/(?<=[。．！？!?\n])/);
  const pieces: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > CHUNK_SIZE) {
      if (current) pieces.push(current);
      current = "";
      for (let i = 0; i < sentence.length; i += CHUNK_SIZE) {
        pieces.push(sentence.slice(i, i + CHUNK_SIZE));
      }
      continue;
    }
    if ((current + sentence).length > CHUNK_SIZE) {
      pieces.push(current);
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

export function chunkText(raw: string): string[] {
  const text = normalizeText(raw);
  if (!text) return [];

  const units = text
    .split(/\n\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap(splitLongParagraph);

  const chunks: string[] = [];
  let current = "";
  for (const unit of units) {
    const candidate = current ? `${current}\n\n${unit}` : unit;
    if (candidate.length <= CHUNK_SIZE) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    const tail = current.slice(-OVERLAP);
    current = tail && tail.length + 2 + unit.length <= HARD_LIMIT ? `${tail}\n\n${unit}` : unit;
  }
  if (current) chunks.push(current);

  return chunks.map((c) => c.trim()).filter(Boolean);
}
