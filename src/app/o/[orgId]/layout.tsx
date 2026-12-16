import Link from "next/link";
import { Suspense } from "react";
import { getMyOrganizations, requireOrganization, requireUser } from "@/lib/org/queries";
import { OrgSwitcher } from "@/components/org-switcher";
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
        <OrgNav params={params} />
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

async function OrgNav({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const items = [
    { href: `/o/${org.id}`, label: "ホーム" },
    { href: `/o/${org.id}/members`, label: "メンバー" },
  ];
  return (
    <nav className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mx-auto flex w-full max-w-5xl gap-1 px-4">
        {items.map((item) => (
          <Link key={item.href} href={item.href} className="px-3 py-2 text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
            {item.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
