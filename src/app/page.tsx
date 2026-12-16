import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./(auth)/actions";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-24">
      <p className="text-sm font-medium text-zinc-500">AI Management Partner</p>
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
        経営者の隣に、もう一人の経営パートナーを。
      </h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <AccountStatus />
      </Suspense>
    </main>
  );
}

/** ログイン状態の表示（Cookie を読むため Suspense の内側に置く） */
async function AccountStatus() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email as string | undefined;

  if (!email) {
    return (
      <div className="flex gap-3">
        <Link
          href="/login"
          className="rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900"
        >
          ログイン
        </Link>
        <Link
          href="/signup"
          className="rounded-md border border-zinc-300 px-4 py-2.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          新規登録
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="leading-7 text-zinc-600 dark:text-zinc-400">{email} でログイン中です。</p>
      <div className="flex gap-3">
      <Link
        href="/dashboard"
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900"
      >
        アプリを開く
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          ログアウト
        </button>
      </form>
      </div>
    </div>
  );
}
