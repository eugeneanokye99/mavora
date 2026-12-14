"use client";

import { useActionState, useEffect, useRef } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { SubmitButton } from "@/components/app/submit-button";
import { recordSupplierPaymentAction } from "./actions";

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function SupplierPaymentForm({
  invoiceId,
  outstanding,
  defaultPaidAt,
}: {
  invoiceId: string;
  outstanding: string;
  defaultPaidAt: string;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => recordSupplierPaymentAction(formData),
    initialActionState,
  );

  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok, state.message]);

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const value = (key: string, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : fallback;

  return (
    <div className="space-y-3">
      {state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success"
          role="status"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <form key={attempt} ref={formRef} action={formAction} className="space-y-3">
        <input type="hidden" name="invoiceId" value={invoiceId} />

        <FormField
          label="Amount"
          htmlFor="amount"
          required
          hint={`Outstanding ${formatMoney(outstanding)}`}
          error={state.errors?.amount?.[0]}
        >
          <MoneyInput
            name="amount"
            required
            defaultValue={value("amount")}
            placeholder={outstanding}
          />
        </FormField>

        <FormField label="Method" htmlFor="method" required error={state.errors?.method?.[0]}>
          <NativeSelect id="method" name="method" defaultValue={value("method", "BANK_TRANSFER")}>
            <option value="BANK_TRANSFER">Bank transfer</option>
            <option value="CASH">Cash</option>
            <option value="MTN_MOMO">MTN MoMo</option>
            <option value="TELECEL_CASH">Telecel Cash</option>
            <option value="AIRTELTIGO_MONEY">AirtelTigo Money</option>
            <option value="CHEQUE">Cheque</option>
            <option value="CARD">Card</option>
            <option value="OTHER">Other</option>
          </NativeSelect>
        </FormField>

        <FormField label="Payment date" htmlFor="paidAt" error={state.errors?.paidAt?.[0]}>
          <DatePicker
            name="paidAt"
            placeholder="Today"
            defaultValue={parseDate(value("paidAt", defaultPaidAt))}
          />
        </FormField>

        <FormField label="Notes" htmlFor="notes" error={state.errors?.notes?.[0]}>
          <Input
            id="notes"
            name="notes"
            maxLength={300}
            autoComplete="off"
            defaultValue={value("notes")}
            placeholder="Transfer reference, cheque number…"
          />
        </FormField>

        <SubmitButton className="w-full" pendingLabel="Recording payment…">
          Record payment
        </SubmitButton>
      </form>
    </div>
  );
}
