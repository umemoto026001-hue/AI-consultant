import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireOrganization } from "@/lib/org/queries";
import { GOAL_HORIZON_LABEL, type GoalHorizon } from "@/lib/company/fields";
import { GoalForm, GoalItem, type GoalRow } from "./goal-forms";

export const metadata: Metadata = { title: "経営目標 | AI Management Partner" };

export default async function GoalsPage({ params }: PageProps<"/o/[orgId]/company/goals">) {
  const { orgId } = await params;
  const org = await requireOrganization(orgId);
  const supabase = await createClient();

  const { data } = await supabase
    .from("goals")
    .select("id, title, category, horizon, target_value, unit, due_on, note, status")
    .eq("organization_id", org.id)
    .order("created_at", { ascending: true });
  const goals = (data ?? []) as GoalRow[];

  const horizons = Object.keys(GOAL_HORIZON_LABEL) as GoalHorizon[];

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="mb-4 text-sm font-semibold">目標を追加</h2>
        <GoalForm orgId={org.id} />
      </section>

      {goals.length === 0 ? (
        <p className="text-sm text-zinc-500">まだ目標が登録されていません。</p>
      ) : (
        horizons
          .filter((h) => goals.some((g) => g.horizon === h))
          .map((h) => (
            <section key={h} className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">{GOAL_HORIZON_LABEL[h]}</h2>
              <ul className="flex flex-col gap-2">
                {goals
                  .filter((g) => g.horizon === h)
                  .map((g) => (
                    <GoalItem key={g.id} goal={g} />
                  ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}
