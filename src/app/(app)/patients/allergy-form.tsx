"use client";

import { useActionState } from "react";
import { AlertCircle, CheckCircle2, Plus } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { SubmitButton } from "@/components/app/submit-button";
import { ALLERGY_SEVERITIES, ALLERGY_SEVERITY_LABELS } from "@/lib/validation/prescription";
import { addPatientAllergyAction } from "./actions";

export function AllergyForm({ patientId }: { patientId: string }) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => addPatientAllergyAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";

  const value = (key: string) =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : "";

  const error = (field: string) => state.errors?.[field]?.[0];

  return (
    <form key={attempt} action={formAction} className="space-y-3">
      <input type="hidden" name="patientId" value={patientId} />

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      {state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-xs text-success"
          role="status"
        >
          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <FormField label="Allergen" htmlFor="allergen" required error={error("allergen")}>
        <Input
          id="allergen"
          name="allergen"
          required
          maxLength={80}
          autoComplete="off"
          defaultValue={value("allergen")}
          placeholder="Penicillin"
        />
      </FormField>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Reaction" htmlFor="reaction" error={error("reaction")}>
          <Input
            id="reaction"
            name="reaction"
            maxLength={160}
            autoComplete="off"
            defaultValue={value("reaction")}
            placeholder="Rash, swelling…"
          />
        </FormField>
        <FormField label="Severity" htmlFor="severity" error={error("severity")}>
          <NativeSelect id="severity" name="severity" defaultValue={value("severity")}>
            <option value="">Not recorded</option>
            {ALLERGY_SEVERITIES.map((severity) => (
              <option key={severity} value={severity}>
                {ALLERGY_SEVERITY_LABELS[severity]}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>

      <SubmitButton variant="outline" size="sm" pendingLabel="Recording…">
        <Plus className="size-4" aria-hidden />
        Record allergy
      </SubmitButton>
    </form>
  );
}
