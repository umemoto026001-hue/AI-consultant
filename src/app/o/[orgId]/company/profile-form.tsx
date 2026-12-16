"use client";

import { useActionState } from "react";
import { saveProfile, type FormResult } from "@/app/actions/company";
import { PROFILE_SECTIONS, type ProfileFieldKey } from "@/lib/company/fields";
import { Field, FormMessage, SubmitButton, TextAreaField } from "@/components/form";

export type ProfileValues = Partial<Record<ProfileFieldKey | "founded_on", string | null>>;

export function ProfileForm({
  orgId,
  values,
  updatedLabel,
}: {
  orgId: string;
  values: ProfileValues;
  updatedLabel: string | null;
}) {
  const [state, action] = useActionState<FormResult, FormData>(saveProfile.bind(null, orgId), {});

  return (
    <form action={action} className="flex flex-col gap-6">
      {PROFILE_SECTIONS.map((section) => (
        <section
          key={section.title}
          className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <div>
            <h2 className="text-sm font-semibold">{section.title}</h2>
            {"description" in section ? (
              <p className="mt-1 text-xs text-zinc-500">{section.description}</p>
            ) : null}
          </div>
          {section.title === "基本情報" ? (
            <Field
              label="設立年月"
              name="founded_on"
              type="month"
              defaultValue={values.founded_on ? values.founded_on.slice(0, 7) : ""}
            />
          ) : null}
          {section.fields.map((field) =>
            field.kind === "input" ? (
              <Field
                key={field.key}
                label={field.label}
                name={field.key}
                maxLength={field.max}
                placeholder={"placeholder" in field ? field.placeholder : undefined}
                defaultValue={values[field.key] ?? ""}
              />
            ) : (
              <TextAreaField
                key={field.key}
                label={field.label}
                name={field.key}
                maxLength={field.max}
                placeholder={"placeholder" in field ? field.placeholder : undefined}
                defaultValue={values[field.key] ?? ""}
              />
            ),
          )}
        </section>
      ))}

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-4 border-t border-zinc-200 bg-zinc-50/95 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-black/90">
        <SubmitButton pendingText="保存中…">保存する</SubmitButton>
        {state.message ? (
          <div className="flex-1"><FormMessage message={state.message} ok={state.ok} /></div>
        ) : updatedLabel ? (
          <span className="text-xs text-zinc-500">{updatedLabel}</span>
        ) : (
          <span className="text-xs text-zinc-500">まだ登録されていません。分かる項目だけで構いません。</span>
        )}
      </div>
    </form>
  );
}
