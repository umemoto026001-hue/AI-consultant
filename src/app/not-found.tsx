import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-24">
      <h1 className="text-xl font-semibold">ページが見つかりません</h1>
      <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        URLが間違っているか、閲覧する権限がありません。
      </p>
      <Link href="/dashboard" className="text-sm underline underline-offset-4">ホームに戻る</Link>
    </main>
  );
}
