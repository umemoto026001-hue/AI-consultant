import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type {
  AiProvider,
  ConsultRequest,
  ConsultResult,
  ConsultSource,
} from "./types";
import { AiUserFacingError } from "./types";
import { formatSearchResults } from "./format";

/**
 * Anthropic（Claude）を使った AI 相談の実装。
 *
 * API キーは環境変数 ANTHROPIC_API_KEY から SDK が自動で読み込む。
 * （ソースコードにも、ブラウザにも、キーは一切出さない）
 */

export const ANTHROPIC_MODEL = "claude-opus-5-5";

const SEARCH_TOOL_NAME = "search_documents";
/** 1回の質問で資料を検索できる回数 */
const MAX_SEARCHES = 4;
/** 1回の検索で AI に渡す抜粋の数 */
const HITS_PER_SEARCH = 6;
/** AI とのやり取りの最大回数（検索 → 回答 の繰り返し） */
const MAX_ROUNDS = MAX_SEARCHES + 2;

const searchTool: Anthropic.Beta.BetaTool = {
  name: SEARCH_TOOL_NAME,
  description:
    "この企業がアップロードした資料（事業計画書・議事録・データなど）から、キーワードを含む部分を探します。" +
    "query には1〜3語のキーワードを空白区切りで指定します。すべての語を含む部分だけが返るため、" +
    "見つからないときは語を減らしたり言い換えたりして、もう一度探してください。",
  input_schema: {
    type: "object",
    properties: {
      query: { type: "string", description: "検索キーワード（1〜3語、空白区切り）" },
    },
    required: ["query"],
    additionalProperties: false,
  },
  strict: true,
  eager_input_streaming: true,
};

let cachedClient: Anthropic | null = null;
function client(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new AiUserFacingError(
      "AI の設定（APIキー）がまだ登録されていません。運営者に連絡してください。",
    );
  }
  cachedClient ??= new Anthropic();
  return cachedClient;
}

/**
 * 途中で別のモデルに切り替わった（fallback）場合の返し方のルール：
 * 最後の fallback ブロックより前にある思考・ツール呼び出しは返さない。
 */
function contentToEcho(
  content: Anthropic.Beta.BetaContentBlock[],
): Anthropic.Beta.BetaContentBlock[] {
  const last = content.map((b) => b.type).lastIndexOf("fallback");
  if (last < 0) return content;
  return content.filter((b, i) => i >= last || b.type === "text");
}

export const anthropicProvider: AiProvider = {
  async consult(req: ConsultRequest): Promise<ConsultResult> {
    const api = client();

    const messages: Anthropic.Beta.BetaMessageParam[] = [
      ...req.history.map((t) => ({ role: t.role, content: t.content })),
      { role: "user", content: req.question },
    ];

    const sources = new Map<string, ConsultSource>();
    let text = "";
    let model: string = ANTHROPIC_MODEL;
    let inputTokens = 0;
    let outputTokens = 0;
    let searches = 0;

    const emit = (piece: string) => {
      text += piece;
      req.onText(piece);
    };

    for (let round = 0; round < MAX_ROUNDS; round++) {
      // 前の回で文章を書いていたら、続きの前に改行を入れる
      let needsBreak = text.length > 0;

      const stream = api.beta.messages.stream({
        model: ANTHROPIC_MODEL,
        max_tokens: 32000,
        output_config: { effort: "medium" },
        // 安全上の理由で回答を断られたとき、別のモデルで自動的にやり直す
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [
          { type: "text", text: req.instructions },
          { type: "text", text: req.companyContext, cache_control: { type: "ephemeral" } },
        ],
        tools: [searchTool],
        messages,
      });

      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          if (needsBreak) {
            emit("\n\n");
            needsBreak = false;
          }
          emit(event.delta.text);
        } else if (
          event.type === "content_block_start" &&
          event.content_block.type === "tool_use"
        ) {
          req.onStatus("資料を検索しています…");
        }
      }

      const message = await stream.finalMessage();
      model = message.model;
      const u = message.usage;
      inputTokens +=
        u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
      outputTokens += u.output_tokens;

      if (message.stop_reason === "refusal") {
        emit("\n\n（この内容にはお答えできませんでした。質問の表現を変えてお試しください。）");
        break;
      }
      if (message.stop_reason !== "tool_use") {
        if (message.stop_reason === "max_tokens") {
          emit("\n\n（回答が長くなりすぎたため、途中で終了しました。）");
        }
        break;
      }

      // AI が資料の検索を求めた → 検索して結果を返す
      const echoed = contentToEcho(message.content);
      messages.push({ role: "assistant", content: echoed });

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const block of echoed) {
        if (block.type !== "tool_use") continue;
        const input = block.input as { query?: unknown } | null;
        const query = typeof input?.query === "string" ? input.query.trim().slice(0, 100) : "";

        if (!query) {
          results.push({
            type: "tool_result",
            tool_use_id: block.id,
            is_error: true,
            content: "query（検索キーワード）を指定してください。",
          });
          continue;
        }
        if (searches >= MAX_SEARCHES) {
          results.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: "検索回数の上限に達しました。ここまでに得た情報で回答してください。",
          });
          continue;
        }
        searches++;
        const hits = (await req.search(query)).slice(0, HITS_PER_SEARCH);
        for (const h of hits) {
          sources.set(`${h.documentId}:${h.chunkIndex}`, {
            documentId: h.documentId,
            title: h.documentTitle,
            chunkIndex: h.chunkIndex,
          });
        }
        results.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: formatSearchResults(query, hits),
        });
      }

      if (results.length === 0) break;
      messages.push({ role: "user", content: results });
      req.onStatus("回答を作成しています…");
    }

    if (!text.trim()) {
      throw new AiUserFacingError("回答を作成できませんでした。もう一度お試しください。");
    }
    return {
      text,
      model,
      inputTokens,
      outputTokens,
      sources: [...sources.values()].slice(0, 50),
    };
  },
};

/** Anthropic の API エラーを利用者向けの日本語にする */
export function anthropicErrorMessage(error: unknown): string | null {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return "AI の設定（APIキー）が正しくありません。運営者に連絡してください。";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "AI が混み合っています。少し時間をおいてから、もう一度お試しください。";
  }
  if (error instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(error.message)) {
      return "AI の利用料金の残高（クレジット）が不足しています。運営者に連絡してください。";
    }
    return "AI への依頼の形式に問題がありました。運営者に連絡してください。";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "AI に接続できませんでした。時間をおいて、もう一度お試しください。";
  }
  if (error instanceof Anthropic.APIError) {
    return "AI の処理中にエラーが発生しました。時間をおいて、もう一度お試しください。";
  }
  return null;
}
