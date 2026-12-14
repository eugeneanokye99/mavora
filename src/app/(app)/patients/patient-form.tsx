"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, UserRound } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { DatePicker } from "@/components/app/date-picker";
import { SubmitButton } from "@/components/app/submit-button";
import { GENDERS, GENDER_LABELS } from "@/lib/validation/prescription";
import { createPatientAction, updatePatientAction } from "./actions";

export type PatientCustomerOption = {
  id: string;
  name: string;
  phone: string | null;
};

export type PatientFormValues = {
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  nhisNumber: string;
  customerId: string;
  notes: string;
};

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function PatientForm({
  mode,
  patient,
  customers,
}: {
  mode: "create" | "edit";
  patient?: PatientFormValues;
  customers: PatientCustomerOption[];
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) =>
      mode === "edit" ? updatePatientAction(formData) : createPatientAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";

  const value = (key: keyof PatientFormValues, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : (patient?.[key] ?? fallback);

  const error = (field: string) => state.errors?.[field]?.[0];

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {mode === "edit" && patient ? <input type="hidden" name="id" value={patient.id} /> : null}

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
                Patient details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormGrid>
                <FormField label="First name" htmlFor="firstName" required error={error("firstName")}>
                  <Input
                    id="firstName"
                    name="firstName"
                    required
                    maxLength={80}
                    autoComplete="off"
                    defaultValue={value("firstName")}
                    aria-invalid={Boolean(error("firstName"))}
                  />
                </FormField>
                <FormField label="Last name" htmlFor="lastName" required error={error("lastName")}>
                  <Input
                    id="lastName"
                    name="lastName"
                    required
                    maxLength={80}
                    autoComplete="off"
                    defaultValue={value("lastName")}
                    aria-invalid={Boolean(error("lastName"))}
                  />
                </FormField>
              </FormGrid>

              <FormGrid>
                <FormField label="Date of birth" htmlFor="dateOfBirth" error={error("dateOfBirth")}>
                  <DatePicker
                    name="dateOfBirth"
                    defaultValue={parseDate(value("dateOfBirth"))}
                    placeholder="Not recorded"
                    clearable
                  />
                </FormField>
                <FormField label="Gender" htmlFor="gender" required error={error("gender")}>
                  <NativeSelect id="gender" name="gender" defaultValue={value("gender", "UNKNOWN")}>
                    {GENDERS.map((gender) => (
                      <option key={gender} value={gender}>
                        {GENDER_LABELS[gender]}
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
                    placeholder="+233 …"
                  />
                </FormField>
                <FormField
                  label="NHIS number"
                  htmlFor="nhisNumber"
                  hint="Optional. Used on claims later."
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
              </FormGrid>

              <FormField label="Notes" htmlFor="notes" error={error("notes")}>
                <Textarea
                  id="notes"
                  name="notes"
                  rows={3}
                  maxLength={500}
                  defaultValue={value("notes")}
                  placeholder="Chronic conditions, care notes…"
                />
              </FormField>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Customer account</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <FormField
                label="Linked customer"
                htmlFor="customerId"
                hint="Optional. Links prescriptions and sales to a customer ledger."
                error={error("customerId")}
              >
                <NativeSelect
                  id="customerId"
                  name="customerId"
                  defaultValue={value("customerId")}
                >
                  <option value="">Not linked</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                      {customer.phone ? ` · ${customer.phone}` : ""}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <SubmitButton className="w-full" size="lg" pendingLabel="Saving patient…">
              {mode === "edit" ? "Save changes" : "Register patient"}
            </SubmitButton>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              render={<Link href={patient ? `/patients/${patient.id}` : "/patients"} />}
            >
              Cancel
            </Button>
            {mode === "create" ? (
              <p className="text-center text-xs text-muted-foreground">
                The next patient reference is assigned automatically.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </form>
  );
}
