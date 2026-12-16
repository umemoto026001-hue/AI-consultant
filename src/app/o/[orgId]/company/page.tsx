import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization } from "@/lib/org/queries";
import { ProfileForm, type ProfileValues } from "./profile-form";

export const metadata: Metadata = { title: "企業情報 | AI Management Partner" };

export default async function CompanyProfilePage({ params }: PageProps<"/o/[orgId]/company">) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("company_profiles")
    .select("*")
    .eq("organization_id", org.id)
    .maybeSingle();

  let updatedLabel: string | null = null;
  if (profile?.updated_at) {
    const { data: editor } = profile.updated_by
      ? await supabase.from("profiles").select("display_name, email").eq("id", profile.updated_by).maybeSingle()
      : { data: null };
    const when = new Date(profile.updated_at as string).toLocaleString("ja-JP", {
      timeZone: "Asia/Tokyo",
      dateStyle: "medium",
      timeStyle: "short",
    });
    updatedLabel = `最終更新：${when}${editor ? `（${editor.display_name || editor.email}）` : ""}`;
  }

  return (
    <ProfileForm
      orgId={org.id}
      values={(profile ?? {}) as ProfileValues}
      updatedLabel={updatedLabel}
    />
  );
}
