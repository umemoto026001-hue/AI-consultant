import type { ConsultSource } from "@/lib/ai/types";

/** サーバーからブラウザへ、1行ずつ送る出来事（NDJSON） */
export type ConsultStreamEvent =
  | { type: "status"; message: string }
  | { type: "text"; text: string }
  | { type: "sources"; sources: ConsultSource[] }
  | { type: "done"; messageId: string | null }
  | { type: "error"; message: string };

/**
 * 届いた文字のかたまりを行に分けて、出来事として取り出す。
 * 行の途中で切れた部分は次回に持ち越す。
 */
export function createEventParser(onEvent: (event: ConsultStreamEvent) => void) {
  let buffer = "";
  return {
    push(chunk: string) {
      buffer += chunk;
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        try {
          onEvent(JSON.parse(line) as ConsultStreamEvent);
        } catch {
          // 壊れた行は無視する
        }
      }
    },
    flush() {
      const rest = buffer.trim();
      buffer = "";
      if (!rest) return;
      try {
        onEvent(JSON.parse(rest) as ConsultStreamEvent);
      } catch {
        // 無視
      }
    },
  };
}
