import Link from "next/link";
import { Suspense } from "react";
import { getMyOrganizations, requireOrganization, requireUser } from "@/lib/org/queries";
import { OrgSwitcher } from "@/components/org-switcher";
import { OrgNav } from "@/components/org-nav";
import { signOut } from "@/app/(auth)/actions";

export default function OrgLayout({ children, params }: LayoutProps<"/o/[orgId]">) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="text-sm font-semibold">
              AI Management Partner
            </Link>
            <Suspense fallback={<span className="text-sm text-zinc-400">…</span>}>
              <HeaderOrgSwitcher params={params} />
            </Suspense>
          </div>
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <Suspense fallback={null}>
        <OrgNavForOrg params={params} />
      </Suspense>
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
          {children}
        </Suspense>
      </div>
    </div>
  );
}

async function HeaderOrgSwitcher({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const orgs = await getMyOrganizations();
  return <OrgSwitcher current={org.id} organizations={orgs} />;
}

async function UserMenu() {
  const user = await requireUser();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="hidden text-zinc-500 sm:inline">{user.email}</span>
      <form action={signOut}>
        <button type="submit" className="rounded-md border border-zinc-300 px-3 py-1.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
          ログアウト
        </button>
      </form>
    </div>
  );
}

async function OrgNavForOrg({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  return <OrgNav orgId={org.id} />;
}
