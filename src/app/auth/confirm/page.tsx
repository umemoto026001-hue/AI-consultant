import type { Metadata } from "next";
import { Suspense } from "react";
import { confirmEmailLink } from "./actions";
import { SubmitButton } from "@/components/form";

export const metadata: Metadata = {
  title: "メールアドレスの確認 | AI Management Partner",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-50 px-4 py-16 dark:bg-black">
      <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
          <ConfirmForm searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function ConfirmForm({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const value = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const type = value("type");
  const isRecovery = type === "recovery";

  return (
    <form action={confirmEmailLink} className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">
        {isRecovery ? "パスワードの再設定" : "メールアドレスの確認"}
      </h1>
      <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        {isRecovery
          ? "下のボタンを押して、新しいパスワードの設定に進んでください。"
          : "下のボタンを押すと登録が完了します。"}
      </p>
      <input type="hidden" name="token_hash" value={value("token_hash")} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="next" value={value("next")} />
      <SubmitButton pendingText="確認中…">
        {isRecovery ? "パスワードの再設定へ進む" : "登録を完了する"}
      </SubmitButton>
    </form>
  );
}
