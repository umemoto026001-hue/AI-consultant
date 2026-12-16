"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/org/ids";
import { NO_PERMISSION_MESSAGE, toJapaneseDbMessage } from "@/lib/db-errors";
import {
  GOAL_CATEGORY_LABEL,
  GOAL_HORIZON_LABEL,
  GOAL_STATUS_LABEL,
  PROFILE_SECTIONS,
} from "@/lib/company/fields";

export type FormResult = { ok?: boolean; message?: string };

async function authed(...ids: string[]) {
  if (!ids.every(isUuid)) throw new Error("invalid id");
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  return supabase;
}

// =====================================================================
// 企業プロフィール（メンバー全員が編集可。権限は RLS で判定）
// =====================================================================
export async function saveProfile(
  orgId: string,
  _prev: FormResult,
  formData: FormData,
): Promise<FormResult> {
  const supabase = await authed(orgId);

  const row: Record<string, string | null> = { organization_id: orgId };
  for (const section of PROFILE_SECTIONS) {
    for (const field of section.fields) {
      const value = String(formData.get(field.key) ?? "").trim();
      if (value.length > field.max) {
        return { message: `「${field.label}」は${field.max.toLocaleString()}文字以内で入力してください。` };
      }
      row[field.key] = value || null;
    }
  }

  // 設立年月（YYYY-MM）→ その月の1日として保存
  const founded = String(formData.get("founded_on") ?? "").trim();
  if (founded && !/^\d{4}-(0[1-9]|1[0-2])$/.test(founded)) {
    return { message: "設立年月の形式が正しくありません。" };
  }
  row.founded_on = founded ? `${founded}-01` : null;

  const { error } = await supabase
    .from("company_profiles")
    .upsert(row, { onConflict: "organization_id" });
  if (error) return { message: toJapaneseDbMessage(error, "save_profile") };

  refresh();
  return { ok: true, message: "保存しました。" };
}

// =====================================================================
// 経営目標
// =====================================================================
function readGoal(formData: FormData): { goal?: Record<string, unknown>; message?: string } {
  const title = String(formData.get("title") ?? "").trim();
  const category = String(formData.get("category") ?? "other");
  const horizon = String(formData.get("horizon") ?? "1y");
  const status = String(formData.get("status") ?? "active");
  const unit = String(formData.get("unit") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const dueOn = String(formData.get("due_on") ?? "").trim();
  const targetRaw = String(formData.get("target_value") ?? "").replace(/[,，\s]/g, "");

  if (title.length < 1 || title.length > 200) return { message: "目標は1〜200文字で入力してください。" };
  if (!(category in GOAL_CATEGORY_LABEL) || !(horizon in GOAL_HORIZON_LABEL) || !(status in GOAL_STATUS_LABEL)) {
    return { message: "入力内容が正しくありません。" };
  }
  if (unit.length > 20) return { message: "単位は20文字以内で入力してください。" };
  if (note.length > 5000) return { message: "補足は5,000文字以内で入力してください。" };
  if (dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) return { message: "期限の形式が正しくありません。" };

  let target: number | null = null;
  if (targetRaw) {
    target = Number(targetRaw);
    if (!Number.isFinite(target) || Math.abs(target) >= 1e15) {
      return { message: "数値目標には数字を入力してください。" };
    }
  }

  return {
    goal: {
      title,
      category,
      horizon,
      status,
      unit: unit || null,
      note: note || null,
      due_on: dueOn || null,
      target_value: target,
    },
  };
}

export async function createGoal(orgId: string, _prev: FormResult, formData: FormData): Promise<FormResult> {
  const supabase = await authed(orgId);
  const { goal, message } = readGoal(formData);
  if (!goal) return { message };
  const { error } = await supabase.from("goals").insert({ ...goal, organization_id: orgId });
  if (error) return { message: toJapaneseDbMessage(error, "create_goal") };
  refresh();
  return { ok: true, message: "目標を追加しました。" };
}

export async function updateGoal(goalId: string, _prev: FormResult, formData: FormData): Promise<FormResult> {
  const supabase = await authed(goalId);
  const { goal, message } = readGoal(formData);
  if (!goal) return { message };
  const { data, error } = await supabase.from("goals").update(goal).eq("id", goalId).select("id");
  if (error) return { message: toJapaneseDbMessage(error, "update_goal") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  refresh();
  return { ok: true, message: "保存しました。" };
}

export async function deleteGoal(goalId: string): Promise<FormResult> {
  const supabase = await authed(goalId);
  const { data, error } = await supabase.from("goals").delete().eq("id", goalId).select("id");
  if (error) return { message: toJapaneseDbMessage(error, "delete_goal") };
  if (!data?.length) return { message: NO_PERMISSION_MESSAGE };
  refresh();
  return { ok: true };
}
