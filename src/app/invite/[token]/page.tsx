import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { acceptInvitationByToken } from "@/app/actions/members";
import { AcceptButton } from "@/components/accept-button";
import { ROLE_LABEL, type OrgRole } from "@/lib/org/types";

export const metadata: Metadata = {
  title: "招待 | AI Management Partner",
  // 招待リンクを検索エンジンや外部に記録させない
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-50 px-4 py-16 dark:bg-black">
      <div className="w-full max-w-sm">
        <p className="mb-6 text-center text-sm font-medium text-zinc-500">AI Management Partner</p>
        <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
            <InviteContent params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function InviteContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();

  const { data: preview } = await supabase
    .rpc("get_invitation_preview", { p_token: token })
    .maybeSingle<{ organization_name: string; role: OrgRole; expires_at: string }>();

  if (!preview) {
    return (
      <>
        <h1 className="mb-2 text-xl font-semibold">招待リンクが無効です</h1>
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          有効期限切れ、使用済み、または取り消された招待です。招待した方に、新しい招待リンクを発行してもらってください。
        </p>
      </>
    );
  }

  const { data: claims } = await supabase.auth.getClaims();
  const email = claims?.claims?.email as string | undefined;
  const next = encodeURIComponent(`/invite/${token}`);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">{preview.organization_name}</h1>
        <p className="mt-1 text-sm text-zinc-500">
          に「{ROLE_LABEL[preview.role]}」として招待されています。
        </p>
      </div>
      {email ? (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {email} で参加します。招待されたメールアドレスと異なる場合は、ログアウトしてから招待されたメールアドレスでログインしてください。
          </p>
          <AcceptButton action={acceptInvitationByToken.bind(null, token)} />
        </>
      ) : (
        <>
          <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            参加するには、<strong>招待されたメールアドレス</strong>で新規登録またはログインしてください。
            登録後、ログインするとこの招待が表示されます。
          </p>
          <div className="flex flex-col gap-2">
            <Link
              href="/signup"
              className="rounded-md bg-zinc-900 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900"
            >
              新規登録（はじめての方）
            </Link>
            <Link
              href={`/login?next=${next}`}
              className="rounded-md border border-zinc-300 px-4 py-2.5 text-center text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              ログイン（登録済みの方）
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
