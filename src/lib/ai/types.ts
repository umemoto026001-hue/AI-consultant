/**
 * AI 呼び出しの「共通の形」。
 *
 * 画面や DB の処理はこの型だけを使い、どの AI 会社を使っているかを知らない。
 * 将来ほかの会社の AI に乗り換えるときは、この型に合う実装を1つ追加するだけで済む。
 */

/** 会話の1往復ぶんの発言（過去の履歴として AI に渡す） */
export type ChatTurn = { role: "user" | "assistant"; content: string };

/** 資料検索の結果1件 */
export type SearchHit = {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
};

/** AI が参照した資料の場所（画面で「参照した資料」として表示する） */
export type ConsultSource = { documentId: string; title: string; chunkIndex: number };

export type ConsultRequest = {
  /** AI の役割と回答ルール */
  instructions: string;
  /** 企業のプロフィール・目標・資料一覧など（参考データ） */
  companyContext: string;
  /** これまでの会話（古い順） */
  history: ChatTurn[];
  /** 今回の質問 */
  question: string;
  /** 資料を探す関数。企業の範囲は呼び出し側で固定してある */
  search: (query: string) => Promise<SearchHit[]>;
  /** 回答の文字が届くたびに呼ばれる */
  onText: (text: string) => void;
  /** 「資料を検索しています」などの途中経過 */
  onStatus: (message: string) => void;
};

export type ConsultResult = {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  sources: ConsultSource[];
};

export interface AiProvider {
  consult(request: ConsultRequest): Promise<ConsultResult>;
}

/** 利用者にそのまま見せてよいメッセージを持つエラー */
export class AiUserFacingError extends Error {}
