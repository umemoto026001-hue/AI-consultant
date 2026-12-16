import Link from "next/link";

export default function AuthErrorPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-24">
      <h1 className="text-xl font-semibold">リンクを確認できませんでした</h1>
      <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        リンクの有効期限が切れているか、すでに使用済みの可能性があります。
        また、登録やパスワード再設定を行ったときと同じブラウザでリンクを開く必要があります。
      </p>
      <div className="flex gap-4 text-sm">
        <Link href="/login" className="underline underline-offset-4">ログイン</Link>
        <Link href="/reset-password" className="underline underline-offset-4">パスワード再設定</Link>
      </div>
    </main>
  );
}
