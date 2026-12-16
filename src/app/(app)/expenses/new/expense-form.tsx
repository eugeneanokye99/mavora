"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, Receipt } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { SALE_PAYMENT_METHOD_LABELS, type SalePaymentMethod } from "@/lib/validation/sale";
import { EXPENSE_METHODS } from "@/lib/validation/finance";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { SubmitButton } from "@/components/app/submit-button";
import { recordExpenseAction } from "../actions";

export type ExpenseCategoryOption = { id: string; name: string };

export function ExpenseForm({ categories }: { categories: ExpenseCategoryOption[] }) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => recordExpenseAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";

  const value = (key: string, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : fallback;

  const error = (field: string) => state.errors?.[field]?.[0];

  const payee = value("payee");
  const description = value("description");
  const amount = value("amount");
  const preview = Number(amount) > 0 ? formatMoney(amount) : null;

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_19rem]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="size-4 text-muted-foreground" aria-hidden />
              Expense details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormGrid>
              <FormField
                label="Category"
                htmlFor="categoryId"
                required
                error={error("categoryId")}
              >
                <NativeSelect
                  id="categoryId"
                  name="categoryId"
                  defaultValue={value("categoryId", categories[0]?.id ?? "")}
                  required
                  aria-invalid={Boolean(error("categoryId"))}
                >
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>

              <FormField label="Amount" htmlFor="amount" required error={error("amount")}>
                <MoneyInput
                  name="amount"
                  id="amount"
                  defaultValue={amount}
                  required
                  className="w-full"
                />
              </FormField>
            </FormGrid>

            <FormGrid>
              <FormField
                label="Paid on"
                htmlFor="paidAt"
                hint="Defaults to today. Future dates are rejected."
                error={error("paidAt")}
              >
                <DatePicker name="paidAt" defaultValue={new Date()} />
              </FormField>

              <FormField
                label="Paid via"
                htmlFor="method"
                required
                error={error("method")}
              >
                <NativeSelect
                  id="method"
                  name="method"
                  defaultValue={value("method", "CASH")}
                  required
                >
                  {EXPENSE_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {SALE_PAYMENT_METHOD_LABELS[method as SalePaymentMethod]}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
            </FormGrid>

            <FormField
              label="Payee"
              htmlFor="payee"
              hint="Who received the money, if it was not a bank or card payment."
              error={error("payee")}
            >
              <Input
                id="payee"
                name="payee"
                maxLength={160}
                autoComplete="off"
                defaultValue={payee}
                placeholder="e.g. ECG, landlord, delivery rider"
              />
            </FormField>

            <FormField
              label="Description"
              htmlFor="description"
              required
              hint="What the money was spent on. This becomes part of the permanent record."
              error={error("description")}
            >
              <Textarea
                id="description"
                name="description"
                rows={3}
                maxLength={300}
                required
                defaultValue={description}
                aria-invalid={Boolean(error("description"))}
                placeholder="e.g. Electricity bill for the dispensary for November"
              />
            </FormField>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="lg:sticky lg:top-4">
            <CardHeader>
              <CardTitle>Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Amount</span>
                <span className="tabular font-heading text-lg font-semibold">
                  {preview ?? "GH₵0.00"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Expenses are append-only. Once recorded they can only be corrected with an
                adjusting entry, so check the category and amount before saving.
              </p>
              <SubmitButton className="w-full" pendingLabel="Recording…">
                Record expense
              </SubmitButton>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                render={<Link href="/expenses" />}
              >
                Cancel
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
