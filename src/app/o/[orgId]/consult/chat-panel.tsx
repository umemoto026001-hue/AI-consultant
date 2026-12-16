"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ConsultSource } from "@/lib/ai/types";
import { createEventParser } from "@/lib/consult/events";
import { createConversation } from "@/app/actions/consult";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "ok" | "error";
  sources: ConsultSource[];
};

const EXAMPLES = [
  "今の経営目標を達成するうえで、一番の課題は何だと思いますか？",
  "来期の重点施策を3つ提案してください。メリットとリスクも教えてください。",
  "登録した資料の中から、売上に関する情報を整理してください。",
];

export function ChatPanel({
  orgId,
  conversationId: initialConversationId,
  initialMessages,
}: {
  orgId: string;
  conversationId: string | null;
  initialMessages: ChatMessage[];
}) {
  const router = useRouter();
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => bottomRef.current?.scrollIntoView({ block: "end" });

  /** 返ってくる途中の回答（最後の1件）を書き換える */
  const updateLast = (fn: (m: ChatMessage) => ChatMessage) =>
    setMessages((prev) => {
      const next = [...prev];
      next[next.length - 1] = fn(next[next.length - 1]);
      return next;
    });

  async function send(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setStatus("考えています…");

    try {
      // 新しい相談なら、まず相談を作る
      let convId = conversationId;
      if (!convId) {
        const created = await createConversation(orgId, text);
        if (!created.id) {
          setError(created.message ?? "相談を始められませんでした。");
          return;
        }
        convId = created.id;
        setConversationId(convId);
        window.history.replaceState(null, "", `/o/${orgId}/consult/${convId}`);
      }

      const tempId = `local-${messages.length}`;
      setMessages((prev) => [
        ...prev,
        { id: `${tempId}-q`, role: "user", content: text, status: "ok", sources: [] },
        { id: `${tempId}-a`, role: "assistant", content: "", status: "ok", sources: [] },
      ]);
      setInput("");
      requestAnimationFrame(scrollToBottom);

      const response = await fetch("/api/consult", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId, message: text }),
      });

      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        const message = body?.error ?? "送信できませんでした。時間をおいて再度お試しください。";
        // 保存されなかった質問は画面から取り除き、入力欄に戻す
        setMessages((prev) => prev.slice(0, -2));
        setInput(text);
        setError(message);
        return;
      }

      const parser = createEventParser((event) => {
        switch (event.type) {
          case "status":
            setStatus(event.message);
            break;
          case "text":
            setStatus(null);
            updateLast((m) => ({ ...m, content: m.content + event.text }));
            break;
          case "sources":
            updateLast((m) => ({ ...m, sources: event.sources }));
            break;
          case "error":
            updateLast((m) => ({ ...m, content: event.message, status: "error" }));
            break;
          case "done":
            break;
        }
      });

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(value);
        scrollToBottom();
      }
      parser.flush();
    } catch {
      setError("通信が途中で切れました。ページを再読み込みすると、保存された回答を確認できます。");
    } finally {
      setBusy(false);
      setStatus(null);
      // 左の一覧（題名・回数）を最新にする
      router.refresh();
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {messages.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            経営の悩みや考えていることを、そのまま書いてください。AIは企業情報・経営目標・資料を確認したうえで答えます。
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setInput(example)}
                className="rounded-md border border-zinc-200 px-3 py-2 text-left text-sm hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <ol className="flex flex-col gap-4">
          {messages.map((m, i) => (
            <li key={m.id}>
              {m.role === "user" ? (
                <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-xl bg-zinc-900 px-4 py-3 text-sm leading-7 text-white dark:bg-zinc-100 dark:text-zinc-900">
                  {m.content}
                </div>
              ) : (
                <AssistantMessage
                  orgId={orgId}
                  message={m}
                  status={busy && i === messages.length - 1 ? status : null}
                />
              )}
            </li>
          ))}
        </ol>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="sticky bottom-0 flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
      >
        {error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
            {error}
          </p>
        ) : null}
        <label htmlFor="consult-input" className="sr-only">
          相談内容
        </label>
        <textarea
          id="consult-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl+Enter（Mac は ⌘+Enter）で送信。Enter だけなら改行
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(input);
            }
          }}
          rows={4}
          maxLength={4000}
          disabled={busy}
          placeholder="相談したいことを入力してください"
          className="w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm leading-7 outline-none focus:border-zinc-500 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zinc-400">Ctrl+Enter（⌘+Enter）でも送信できます</span>
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {busy ? "回答中…" : "送信する"}
          </button>
        </div>
      </form>
      <div ref={bottomRef} />
    </div>
  );
}

function AssistantMessage({
  orgId,
  message,
  status,
}: {
  orgId: string;
  message: ChatMessage;
  status: string | null;
}) {
  if (message.status === "error") {
    return (
      <div role="alert" className="max-w-[85%] rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
        {message.content}
      </div>
    );
  }

  // 同じ資料の断片をまとめる
  const byDocument = new Map<string, { title: string; parts: number[] }>();
  for (const s of message.sources) {
    const entry = byDocument.get(s.documentId) ?? { title: s.title, parts: [] };
    entry.parts.push(s.chunkIndex);
    byDocument.set(s.documentId, entry);
  }

  return (
    <div className="max-w-[95%] rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
      {status ? <p className="mb-2 animate-pulse text-xs text-zinc-500">{status}</p> : null}
      {message.content ? (
        <div className="prose-consult text-sm leading-7">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
        </div>
      ) : null}
      {byDocument.size > 0 ? (
        <details className="mt-3 border-t border-zinc-100 pt-2 text-xs text-zinc-500 dark:border-zinc-800">
          <summary className="cursor-pointer">AIが確認した資料（{byDocument.size}件）</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {[...byDocument].map(([docId, d]) => (
              <li key={docId}>
                {d.title}：
                {d.parts
                  .sort((a, b) => a - b)
                  .map((part) => (
                    <Link
                      key={part}
                      href={`/o/${orgId}/company/documents/${docId}#chunk-${part}`}
                      className="ml-1 underline hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      断片{part + 1}
                    </Link>
                  ))}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
