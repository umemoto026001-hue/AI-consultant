import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization, requireUser } from "@/lib/org/queries";
import { ROLE_LABEL } from "@/lib/org/types";
import { PageHeader } from "@/components/page-header";
import { DisplayNameForm, OrganizationNameForm } from "./settings-forms";

export const metadata: Metadata = { title: "設定 | AI Management Partner" };

const card = "rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950";

export default async function SettingsPage({ params }: PageProps<"/o/[orgId]/settings">) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const me = await requireUser();
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", me.id)
    .maybeSingle();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="設定" description="企業とアカウントの設定を変更します。" />

      <section className={card}>
        <h2 className="mb-4 text-sm font-semibold">企業の設定</h2>
        {org.role === "admin" ? (
          <OrganizationNameForm orgId={org.id} name={org.name} />
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            企業名：{org.name}（変更できるのは企業管理者のみです）
          </p>
        )}
        <p className="mt-4 text-sm">
          <Link href={`/o/${org.id}/members`} className="underline underline-offset-4">
            メンバーの招待・権限の変更はこちら
          </Link>
        </p>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-sm font-semibold">あなたのアカウント</h2>
        <p className="mb-4 text-xs text-zinc-500">
          {me.email}・この企業での権限：{ROLE_LABEL[org.role]}
        </p>
        <DisplayNameForm displayName={(profile?.display_name as string | null) ?? ""} />
        <p className="mt-4 text-sm">
          <Link href="/reset-password" className="underline underline-offset-4">
            パスワードを変更する（再設定メールを送信）
          </Link>
        </p>
      </section>
    </div>
  );
}
