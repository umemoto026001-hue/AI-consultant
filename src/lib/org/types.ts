export type OrgRole = "admin" | "member";

export type MyOrganization = {
  id: string;
  name: string;
  role: OrgRole;
};

export const ROLE_LABEL: Record<OrgRole, string> = {
  admin: "企業管理者",
  member: "一般メンバー",
};
