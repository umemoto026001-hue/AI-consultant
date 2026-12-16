import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization, requireUser } from "@/lib/org/queries";
import { ROLE_LABEL, type OrgRole } from "@/lib/org/types";
import { InviteForm } from "./invite-form";
import { MemberControls, RevokeInvitationButton } from "./member-controls";

export const metadata: Metadata = { title: "メンバー | AI Management Partner" };

type MemberRow = { userId: string; role: OrgRole; name: string | null; email: string | null };

export default async function MembersPage({ params }: PageProps<"/o/[orgId]/members">) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const me = await requireUser();
  const isAdmin = org.role === "admin";
  const supabase = await createClient();

  // メンバー一覧（RLS により、この企業に所属している場合のみ取得できる）
  const { data: memberRows, error } = await supabase
    .from("organization_members")
    .select("user_id, role, created_at")
    .eq("organization_id", org.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const userIds = (memberRows ?? []).map((m) => m.user_id as string);
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("id, display_name, email").in("id", userIds)
    : { data: [] };
  const profileById = new Map((profiles ?? []).map((p) => [p.id as string, p]));

  const members: MemberRow[] = (memberRows ?? []).map((m) => {
    const p = profileById.get(m.user_id as string);
    return {
      userId: m.user_id as string,
      role: m.role as OrgRole,
      name: (p?.display_name as string | null) ?? null,
      email: (p?.email as string | null) ?? null,
    };
  });

  // 未使用の招待（企業管理者のみ RLS で取得できる）
  const { data: invitations } = isAdmin
    ? await supabase
        .from("organization_invitations")
        .select("id, email, role, expires_at")
        .eq("organization_id", org.id)
        .is("accepted_at", null)
        .order("created_at", { ascending: false })
    : { data: [] };

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm text-zinc-500">設定</p>
        <h1 className="text-2xl font-semibold tracking-tight">メンバー</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {isAdmin
            ? "メンバーの招待・権限の変更・削除ができます。"
            : "メンバーの招待や権限の変更は、企業管理者が行います。"}
        </p>
      </div>

      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="border-b border-zinc-100 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
          メンバー（{members.length}人）
        </h2>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {m.name || m.email || "（名前未設定）"}
                  {m.userId === me.id ? <span className="ml-2 text-xs text-zinc-500">（あなた）</span> : null}
                </p>
                {m.name && m.email ? <p className="truncate text-xs text-zinc-500">{m.email}</p> : null}
              </div>
              <MemberControls
                orgId={org.id}
                userId={m.userId}
                role={m.role}
                isSelf={m.userId === me.id}
                canManage={isAdmin}
                roleLabel={ROLE_LABEL[m.role]}
              />
            </li>
          ))}
        </ul>
      </section>

      {isAdmin ? (
        <>
          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 className="mb-1 text-sm font-semibold">メンバーを招待</h2>
            <p className="mb-4 text-xs leading-5 text-zinc-500">
              招待リンクを発行します。リンクをコピーして、メールやチャットで相手に送ってください。
              相手は、招待したメールアドレスで登録・ログインすると参加できます。
            </p>
            <InviteForm orgId={org.id} />
          </section>

          <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <h2 className="border-b border-zinc-100 px-5 py-3 text-sm font-semibold dark:border-zinc-800">
              招待中（{invitations?.length ?? 0}件）
            </h2>
            {invitations?.length ? (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {invitations.map((inv) => {
                  const expired = isExpired(inv.expires_at as string);
                  return (
                    <li key={inv.id as string} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm">{inv.email as string}</p>
                        <p className="text-xs text-zinc-500">
                          {ROLE_LABEL[inv.role as OrgRole]}・
                          {expired
                            ? "有効期限切れ"
                            : `${new Date(inv.expires_at as string).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })} まで有効`}
                        </p>
                      </div>
                      <RevokeInvitationButton orgId={org.id} invitationId={inv.id as string} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-5 py-4 text-sm text-zinc-500">未使用の招待はありません。</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function isExpired(expiresAt: string): boolean {
  return new Date(expiresAt).getTime() < Date.now();
}
