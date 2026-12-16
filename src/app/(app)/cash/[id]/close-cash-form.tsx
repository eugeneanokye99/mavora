"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Calculator } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/app/form-field";
import { MoneyInput } from "@/components/app/money-input";
import { Textarea } from "@/components/ui/textarea";
import { SubmitButton } from "@/components/app/submit-button";
import { closeCashSessionAction } from "../actions";

export function CloseCashForm({
  sessionId,
  expectedPesewas,
}: {
  sessionId: string;
  expectedPesewas: number;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => closeCashSessionAction(formData),
    initialActionState,
  );

  const [counted, setCounted] = useState(String((expectedPesewas / 100).toFixed(2)));
  const countedPesewas = Math.round(Number(counted || 0) * 100);
  const variance = countedPesewas - expectedPesewas;

  const error = (field: string) => state.errors?.[field]?.[0];

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="sessionId" value={sessionId} />

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calculator className="size-4 text-muted-foreground" aria-hidden />
            Close the session
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField
            label="Counted cash"
            htmlFor="countedCash"
            required
            hint="Count the physical cash in the drawer now."
            error={error("countedCash")}
          >
            <MoneyInput
              name="countedCash"
              id="countedCash"
              defaultValue={counted}
              onChange={(event) => setCounted(event.target.value)}
              required
            />
          </FormField>

          <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Expected cash</span>
              <span className="tabular font-medium">{formatMoney(expectedPesewas / 100)}</span>
            </div>
            <div className="mt-1 flex justify-between gap-3">
              <span className="text-muted-foreground">Variance</span>
              <span
                className={
                  variance === 0
                    ? "tabular font-medium text-muted-foreground"
                    : variance > 0
                      ? "tabular font-medium text-success"
                      : "tabular font-medium text-destructive"
                }
              >
                {formatMoney(variance / 100)}
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {variance === 0
                ? "The drawer balances exactly."
                : variance > 0
                  ? "There is more cash than expected. Count again and add a note before closing."
                  : "Cash is short. Count again and record the reason in the note."}
            </p>
          </div>

          <FormField label="Close note" htmlFor="notes" error={error("notes")}>
            <Textarea
              id="notes"
              name="notes"
              rows={2}
              maxLength={400}
              placeholder="Explain any overage or shortage."
            />
          </FormField>

          <SubmitButton className="w-full" pendingLabel="Closing session…">
            Close session
          </SubmitButton>
        </CardContent>
      </Card>
    </form>
  );
}
