"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, CreditCard, UserRound } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { CUSTOMER_CATEGORIES, CUSTOMER_CATEGORY_LABELS } from "@/lib/validation/customer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput } from "@/components/app/money-input";
import { SubmitButton } from "@/components/app/submit-button";
import { createCustomerAction, updateCustomerAction } from "./actions";

export type CustomerFormValues = {
  id: string;
  number: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  category: string;
  creditLimit: string;
  nhisNumber: string;
  notes: string;
};

export function CustomerForm({
  mode,
  customer,
}: {
  mode: "create" | "edit";
  customer?: CustomerFormValues;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) =>
      mode === "edit" ? updateCustomerAction(formData) : createCustomerAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";

  const value = (key: keyof CustomerFormValues, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : (customer?.[key] ?? fallback);

  const error = (field: string) => state.errors?.[field]?.[0];

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {mode === "edit" && customer ? <input type="hidden" name="id" value={customer.id} /> : null}

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserRound className="size-4 text-muted-foreground" aria-hidden />
                Customer details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {mode === "edit" && customer ? (
                <p className="text-xs text-muted-foreground">
                  Account number{" "}
                  <span className="font-mono text-foreground">{customer.number}</span>
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  A customer number is allocated automatically when you save.
                </p>
              )}

              <FormGrid>
                <FormField label="Full name" htmlFor="name" required error={error("name")}>
                  <Input
                    id="name"
                    name="name"
                    required
                    maxLength={160}
                    autoComplete="off"
                    defaultValue={value("name")}
                    aria-invalid={Boolean(error("name"))}
                  />
                </FormField>
                <FormField label="Account type" htmlFor="category" required error={error("category")}>
                  <NativeSelect
                    id="category"
                    name="category"
                    defaultValue={value("category", "REGULAR")}
                  >
                    {CUSTOMER_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {CUSTOMER_CATEGORY_LABELS[category]}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
              </FormGrid>

              <FormGrid>
                <FormField label="Phone" htmlFor="phone" error={error("phone")}>
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    maxLength={40}
                    autoComplete="off"
                    defaultValue={value("phone")}
                    placeholder="+233 24 000 0000"
                  />
                </FormField>
                <FormField label="Email" htmlFor="email" error={error("email")}>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    maxLength={160}
                    autoComplete="off"
                    defaultValue={value("email")}
                    placeholder="name@example.com"
                  />
                </FormField>
              </FormGrid>

              <FormField label="Address" htmlFor="address" error={error("address")}>
                <Textarea
                  id="address"
                  name="address"
                  rows={2}
                  maxLength={300}
                  defaultValue={value("address")}
                  placeholder="Street, landmark or digital address"
                />
              </FormField>

              <FormField
                label="NHIS number"
                htmlFor="nhisNumber"
                hint="Optional. Used for insurance and corporate claims."
                error={error("nhisNumber")}
              >
                <Input
                  id="nhisNumber"
                  name="nhisNumber"
                  maxLength={40}
                  autoComplete="off"
                  defaultValue={value("nhisNumber")}
                />
              </FormField>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="size-4 text-muted-foreground" aria-hidden />
                Credit account
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                label="Credit limit"
                htmlFor="creditLimit"
                required
                hint="Maximum outstanding balance allowed. Set 0 for cash only."
                error={error("creditLimit")}
              >
                <MoneyInput
                  name="creditLimit"
                  id="creditLimit"
                  defaultValue={value("creditLimit", "0.00")}
                  required
                />
              </FormField>

              <FormField label="Notes" htmlFor="notes" error={error("notes")}>
                <Textarea
                  id="notes"
                  name="notes"
                  rows={3}
                  maxLength={300}
                  defaultValue={value("notes")}
                  placeholder="Account contact, billing arrangement, delivery instructions…"
                />
              </FormField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Account rules</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              <p>Credit sales are blocked once the outstanding balance reaches the limit.</p>
              <p>Payments reduce the account balance and are recorded in the audit trail.</p>
              <p>Inactive accounts keep their history but cannot buy on credit.</p>
              <p>The account number cannot be changed after the customer is created.</p>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <SubmitButton className="w-full" size="lg" pendingLabel="Saving customer…">
              {mode === "edit" ? "Save changes" : "Add customer"}
            </SubmitButton>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              render={
                <Link href={mode === "edit" && customer ? `/customers/${customer.id}` : "/customers"} />
              }
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
