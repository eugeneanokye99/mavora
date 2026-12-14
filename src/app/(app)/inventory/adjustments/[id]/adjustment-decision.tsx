"use client";

import { useActionState } from "react";
import { AlertCircle } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { SubmitButton } from "@/components/app/submit-button";
import { rejectStockAdjustmentAction } from "../../actions";

export function AdjustmentRejectForm({ adjustmentId }: { adjustmentId: string }) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => rejectStockAdjustmentAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const note = typeof submitted.note === "string" ? submitted.note : "";

  return (
    <form key={attempt} action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={adjustmentId} />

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
        label="Why is this being rejected?"
        htmlFor="rejectNote"
        hint="Optional, but helpful to the person who raised it."
        error={state.errors?.note?.[0]}
      >
        <Textarea
          id="rejectNote"
          name="note"
          rows={2}
          maxLength={300}
          defaultValue={note}
          placeholder="e.g. quantities do not match the damage report"
        />
      </FormField>

      <SubmitButton variant="outline" size="sm" pendingLabel="Rejecting…">
        Reject adjustment
      </SubmitButton>
    </form>
  );
}
