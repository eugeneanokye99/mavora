"use client";

import { useActionState } from "react";
import { AlertCircle } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { SALE_PAYMENT_METHODS, SALE_PAYMENT_METHOD_LABELS } from "@/lib/validation/sale";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { SubmitButton } from "@/components/app/submit-button";
import { recordCustomerPaymentAction } from "../actions";

export function CustomerPaymentForm({
  customerId,
  defaultAmount,
}: {
  customerId: string;
  defaultAmount: string;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => recordCustomerPaymentAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";

  const value = (key: string, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : fallback;

  const error = (field: string) => state.errors?.[field]?.[0];

  return (
    <form key={attempt} action={formAction} className="space-y-3">
      <input type="hidden" name="customerId" value={customerId} />

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <FormGrid>
        <FormField label="Amount" htmlFor="paymentAmount" required error={error("amount")}>
          <MoneyInput
            name="amount"
            id="paymentAmount"
            defaultValue={value("amount", defaultAmount)}
            required
          />
        </FormField>
        <FormField label="Method" htmlFor="paymentMethod" required error={error("method")}>
          <NativeSelect id="paymentMethod" name="method" defaultValue={value("method", "CASH")}>
            {SALE_PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>
                {SALE_PAYMENT_METHOD_LABELS[method]}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Received on" htmlFor="paidAt" error={error("paidAt")}>
          <DatePicker name="paidAt" defaultValue={new Date()} />
        </FormField>
        <FormField
          label="Reference"
          htmlFor="paymentReference"
          hint="MoMo transaction ID, cheque number…"
          error={error("reference")}
        >
          <Input
            id="paymentReference"
            name="reference"
            maxLength={80}
            autoComplete="off"
            defaultValue={value("reference")}
          />
        </FormField>
      </FormGrid>

      <FormField label="Notes" htmlFor="paymentNotes" error={error("notes")}>
        <Input
          id="paymentNotes"
          name="notes"
          maxLength={300}
          autoComplete="off"
          defaultValue={value("notes")}
        />
      </FormField>

      <SubmitButton className="w-full" pendingLabel="Recording payment…">
        Record payment
      </SubmitButton>
    </form>
  );
}
