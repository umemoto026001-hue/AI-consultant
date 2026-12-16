import "server-only";
import type { AiProvider } from "./types";
import { anthropicErrorMessage, anthropicProvider } from "./anthropic";

/**
 * 使う AI をここで1か所だけ決める。
 * 別の会社の AI に乗り換えるときは、ここと実装ファイルを差し替える。
 */
export function getAiProvider(): AiProvider {
  return anthropicProvider;
}

/** AI 会社ごとのエラーを利用者向けの日本語に（該当しなければ null） */
export function aiErrorMessage(error: unknown): string | null {
  return anthropicErrorMessage(error);
}
