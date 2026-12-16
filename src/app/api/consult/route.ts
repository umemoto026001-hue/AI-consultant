import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/org/ids";
import { aiErrorMessage, getAiProvider } from "@/lib/ai";
import { AiUserFacingError, type SearchHit } from "@/lib/ai/types";
import {
  buildCompanyContext,
  buildHistory,
  buildInstructions,
  type GoalForAi,
  type StoredMessage,
} from "@/lib/consult/context";
import type { ConsultStreamEvent } from "@/lib/consult/events";

/**
 * AI 相談の送信口。
 *   1. 質問を保存（月の上限・本人確認は DB の関数が行う）
 *   2. 企業情報と過去の会話を集めて AI に渡す
 *   3. 回答を少しずつブラウザに送りながら、最後に DB へ保存する
 *
 * 企業の範囲（organization_id）は、ブラウザから受け取らず、
 * 「本人の相談」から DB が割り出したものだけを使う。
 */

// AI の回答には時間がかかることがあるため、最大5分まで待つ
export const maxDuration = 300;

const MAX_QUESTION_LENGTH = 4000;

function jsonError(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return jsonError(401, "ログインし直してください。");

  let body: { conversationId?: unknown; message?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "送信内容が正しくありません。");
  }
  const conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
  const question = typeof body.message === "string" ? body.message.trim() : "";
  if (!isUuid(conversationId)) return jsonError(400, "相談が見つかりません。");
  if (!question) return jsonError(400, "質問を入力してください。");
  if (question.length > MAX_QUESTION_LENGTH) {
    return jsonError(400, `質問は${MAX_QUESTION_LENGTH.toLocaleString()}文字以内で入力してください。`);
  }

  // ---- 1. 質問を保存（ここで上限・本人確認・二重送信を DB が確認する）----
  const { data: questionId, error: addError } = await supabase.rpc("add_user_message", {
    p_conversation: conversationId,
    p_content: question,
  });
  if (addError || typeof questionId !== "string") {
    const msg = addError?.message ?? "";
    if (msg.includes("monthly ai limit reached")) {
      return jsonError(429, "今月の AI 相談の回数が上限に達しました。来月まで、またはお問い合わせのうえでご利用ください。");
    }
    if (msg.includes("previous message pending")) {
      return jsonError(409, "前の質問への回答を作成中です。回答が表示されてから送ってください。");
    }
    if (addError?.code === "P0002") return jsonError(404, "相談が見つかりません。");
    if (addError?.code === "22023") return jsonError(400, "質問の内容を確認してください。");
    console.error("[consult] add_user_message", { code: addError?.code, msg });
    return jsonError(500, "質問を保存できませんでした。時間をおいて再度お試しください。");
  }

  // ---- 2. 企業情報と過去の会話を集める（すべて RLS の範囲内で読む）----
  const { data: conv } = await supabase
    .from("conversations")
    .select("id, organization_id, organizations(name)")
    .eq("id", conversationId)
    .single();
  if (!conv) return jsonError(404, "相談が見つかりません。");
  const orgId = conv.organization_id as string;
  const orgName =
    (conv.organizations as unknown as { name: string } | null)?.name ?? "この企業";

  const [profileRes, goalsRes, docsRes, msgsRes] = await Promise.all([
    supabase.from("company_profiles").select("*").eq("organization_id", orgId).maybeSingle(),
    supabase
      .from("goals")
      .select("title, category, horizon, target_value, unit, due_on, note, status")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: true }),
    supabase
      .from("company_documents")
      .select("title")
      .eq("organization_id", orgId)
      .eq("status", "ready")
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("conversation_messages")
      .select("id, role, content, status, reply_to")
      .eq("conversation_id", conversationId)
      .neq("id", questionId)
      .order("created_at", { ascending: true }),
  ]);

  const today = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date());

  const companyContext = buildCompanyContext({
    orgName,
    today,
    profile: profileRes.data,
    goals: (goalsRes.data ?? []) as GoalForAi[],
    documents: docsRes.data ?? [],
  });
  const history = buildHistory((msgsRes.data ?? []) as StoredMessage[]);

  const search = async (query: string): Promise<SearchHit[]> => {
    const { data, error } = await supabase.rpc("search_document_chunks", {
      p_org: orgId, // 企業は固定。AI が指定できるのはキーワードだけ
      p_query: query,
      p_limit: 6,
    });
    if (error) {
      console.error("[consult] search", { code: error.code, message: error.message });
      return [];
    }
    return (data ?? []).map(
      (r: { document_id: string; document_title: string; chunk_index: number; content: string }) => ({
        documentId: r.document_id,
        documentTitle: r.document_title,
        chunkIndex: r.chunk_index,
        content: r.content,
      }),
    );
  };

  // ---- 3. 回答を少しずつ送る ----
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: ConsultStreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          open = false; // ブラウザ側が閉じた。処理と保存は最後まで続ける
        }
      };

      try {
        const result = await getAiProvider().consult({
          instructions: buildInstructions(orgName),
          companyContext,
          history,
          question,
          search,
          onText: (text) => send({ type: "text", text }),
          onStatus: (message) => send({ type: "status", message }),
        });

        const { data: answerId, error: saveError } = await supabase.rpc("add_assistant_message", {
          p_user_message: questionId,
          p_content: result.text.slice(0, 20000),
          p_status: "ok",
          p_sources: result.sources,
          p_model: result.model,
          p_input_tokens: result.inputTokens,
          p_output_tokens: result.outputTokens,
        });
        if (saveError) {
          console.error("[consult] save answer", { code: saveError.code, message: saveError.message });
        }
        send({ type: "sources", sources: result.sources });
        send({ type: "done", messageId: typeof answerId === "string" ? answerId : null });
      } catch (error) {
        const message =
          error instanceof AiUserFacingError
            ? error.message
            : (aiErrorMessage(error) ?? "回答の作成中にエラーが発生しました。もう一度お試しください。");
        if (!(error instanceof AiUserFacingError)) console.error("[consult] ai error", error);

        // 失敗も記録して、次の質問を送れる状態にする
        await supabase.rpc("add_assistant_message", {
          p_user_message: questionId,
          p_content: message,
          p_status: "error",
          p_sources: [],
          p_model: null,
          p_input_tokens: null,
          p_output_tokens: null,
        });
        send({ type: "error", message });
      } finally {
        if (open) {
          try {
            controller.close();
          } catch {
            // すでに閉じている
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
