import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getMyOrganizations } from "@/lib/org/queries";
import { createClient } from "@/lib/supabase/server";
import { acceptInvitationById } from "@/app/actions/members";
import { AcceptButton } from "@/components/accept-button";
import type { OrgRole } from "@/lib/org/types";
import { ROLE_LABEL } from "@/lib/org/types";
import { CreateOrgForm } from "./create-org-form";

export const metadata: Metadata = { title: "企業アカウントの作成 | AI Management Partner" };

export default function OnboardingPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-50 px-4 py-16 dark:bg-black">
      <div className="flex w-full max-w-md flex-col gap-6">
        <p className="text-center text-sm font-medium text-zinc-500">AI Management Partner</p>
        <Suspense fallback={null}>
          <PendingInvitations />
        </Suspense>
        <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h1 className="mb-2 text-xl font-semibold">企業アカウントの作成</h1>
          <p className="mb-6 text-sm leading-6 text-zinc-500">
            AIと一緒に経営を考える企業を登録します。作成したあなたが、この企業の「企業管理者」になります。
          </p>
          <CreateOrgForm />
        </div>
        <Suspense fallback={null}>
          <ExistingOrganizations />
        </Suspense>
      </div>
    </main>
  );
}

async function ExistingOrganizations() {
  const orgs = await getMyOrganizations();
  if (orgs.length === 0) return null;
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
      <h2 className="mb-3 text-sm font-semibold">所属している企業</h2>
      <ul className="flex flex-col divide-y divide-zinc-100 dark:divide-zinc-800">
        {orgs.map((org) => (
          <li key={org.id}>
            <Link href={`/o/${org.id}`} className="flex justify-between py-2 text-sm hover:underline">
              <span>{org.name}</span>
              <span className="text-zinc-500">{ROLE_LABEL[org.role]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 自分宛ての招待（招待リンクを開かなくても、ここから参加できる） */
async function PendingInvitations() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_my_invitations");
  const invitations = (data ?? []) as {
    id: string;
    organization_name: string;
    role: OrgRole;
  }[];
  if (invitations.length === 0) return null;

  return (
    <div className="rounded-xl border border-emerald-200 bg-white p-6 shadow-sm dark:border-emerald-900 dark:bg-zinc-950">
      <h2 className="mb-1 text-base font-semibold">招待が届いています</h2>
      <p className="mb-4 text-sm text-zinc-500">参加すると、その企業の画面を利用できます。</p>
      <ul className="flex flex-col gap-4">
        {invitations.map((inv) => (
          <li key={inv.id} className="flex flex-col gap-2">
            <p className="text-sm">
              <span className="font-medium">{inv.organization_name}</span>
              <span className="text-zinc-500">（{ROLE_LABEL[inv.role]}）</span>
            </p>
            <AcceptButton action={acceptInvitationById.bind(null, inv.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
