"use client";

import { useActionState } from "react";
import { AlertCircle } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { SubmitButton } from "@/components/app/submit-button";
import { cancelPrescriptionAction, rejectPrescriptionAction } from "./actions";

export function PrescriptionDecisionForm({
  prescriptionId,
  mode,
}: {
  prescriptionId: string;
  mode: "reject" | "cancel";
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) =>
      mode === "reject" ? rejectPrescriptionAction(formData) : cancelPrescriptionAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const reason = typeof submitted.reason === "string" ? submitted.reason : "";
  const error = state.errors?.reason?.[0];

  return (
    <form key={attempt} action={formAction} className="space-y-2">
      <input type="hidden" name="prescriptionId" value={prescriptionId} />

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <FormField
        label={mode === "reject" ? "Reason for rejection" : "Reason for cancellation"}
        htmlFor={`reason_${mode}`}
        required
        error={error}
      >
        <Textarea
          id={`reason_${mode}`}
          name="reason"
          rows={2}
          required
          minLength={3}
          maxLength={300}
          defaultValue={reason}
          placeholder={
            mode === "reject"
              ? "Illegible, incomplete, unsafe combination…"
              : "Patient declined, duplicate entry…"
          }
        />
      </FormField>

      <SubmitButton
        variant={mode === "reject" ? "destructive" : "outline"}
        size="sm"
        pendingLabel={mode === "reject" ? "Rejecting…" : "Cancelling…"}
      >
        {mode === "reject" ? "Reject prescription" : "Cancel prescription"}
      </SubmitButton>
    </form>
  );
}
