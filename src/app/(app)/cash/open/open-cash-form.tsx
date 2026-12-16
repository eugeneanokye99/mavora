"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, Vault } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput } from "@/components/app/money-input";
import { Textarea } from "@/components/ui/textarea";
import { SubmitButton } from "@/components/app/submit-button";
import { openCashSessionAction } from "../actions";

export type CashRegisterOption = { id: string; name: string; locationName: string | null };

export function OpenCashSessionForm({ registers }: { registers: CashRegisterOption[] }) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => openCashSessionAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";

  const value = (key: string, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : fallback;
  const error = (field: string) => state.errors?.[field]?.[0];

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

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Vault className="size-4 text-muted-foreground" aria-hidden />
            Open a cash session
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField label="Register" htmlFor="registerId" required error={error("registerId")}>
            <NativeSelect
              id="registerId"
              name="registerId"
              defaultValue={value("registerId", registers[0]?.id ?? "")}
              required
            >
              {registers.map((register) => (
                <option key={register.id} value={register.id}>
                  {register.name}
                  {register.locationName ? ` · ${register.locationName}` : ""}
                </option>
              ))}
            </NativeSelect>
          </FormField>

          <FormField
            label="Opening float"
            htmlFor="openingFloat"
            required
            hint="Count the cash in the drawer before the first sale."
            error={error("openingFloat")}
          >
            <MoneyInput name="openingFloat" id="openingFloat" defaultValue={value("openingFloat", "0.00")} required />
          </FormField>

          <FormField label="Notes" htmlFor="notes" error={error("notes")}>
            <Textarea
              id="notes"
              name="notes"
              rows={2}
              maxLength={400}
              defaultValue={value("notes")}
              placeholder="Optional handover note."
            />
          </FormField>

          <div className="flex flex-col gap-2 sm:flex-row">
            <SubmitButton pendingLabel="Opening…">Open session</SubmitButton>
            <Button type="button" variant="ghost" render={<Link href="/cash" />}>
              Cancel
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
