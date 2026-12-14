"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, Building2, ClipboardCheck } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { SubmitButton } from "@/components/app/submit-button";
import { createSupplierAction, updateSupplierAction } from "./actions";

export type SupplierFormValues = {
  id: string;
  code: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  region: string;
  supplierType: string;
  paymentTermsDays: string;
  tin: string;
  status: string;
  notes: string;
};

export function SupplierForm({
  mode,
  supplier,
}: {
  mode: "create" | "edit";
  supplier?: SupplierFormValues;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) =>
      mode === "edit" ? updateSupplierAction(formData) : createSupplierAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";

  const value = (key: keyof SupplierFormValues, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : (supplier?.[key] ?? fallback);

  const error = (field: string) => state.errors?.[field]?.[0];

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {mode === "edit" && supplier ? <input type="hidden" name="id" value={supplier.id} /> : null}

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
                <Building2 className="size-4 text-muted-foreground" aria-hidden />
                Supplier details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormGrid>
                <FormField
                  label="Supplier code"
                  htmlFor="code"
                  required
                  hint="Used on orders and invoices, e.g. SUP-007."
                  error={error("code")}
                >
                  <Input
                    id="code"
                    name="code"
                    required
                    maxLength={24}
                    autoComplete="off"
                    defaultValue={value("code")}
                    aria-invalid={Boolean(error("code"))}
                  />
                </FormField>
                <FormField label="Trading name" htmlFor="name" required error={error("name")}>
                  <Input
                    id="name"
                    name="name"
                    required
                    maxLength={160}
                    defaultValue={value("name")}
                    aria-invalid={Boolean(error("name"))}
                  />
                </FormField>
                <FormField label="Supplier type" htmlFor="supplierType" required error={error("supplierType")}>
                  <NativeSelect
                    id="supplierType"
                    name="supplierType"
                    defaultValue={value("supplierType", "DISTRIBUTOR")}
                  >
                    <option value="MANUFACTURER">Manufacturer</option>
                    <option value="DISTRIBUTOR">Distributor</option>
                    <option value="WHOLESALER">Wholesaler</option>
                    <option value="RETAILER">Retailer</option>
                    <option value="OTHER">Other</option>
                  </NativeSelect>
                </FormField>
                <FormField label="Status" htmlFor="status" required error={error("status")}>
                  <NativeSelect id="status" name="status" defaultValue={value("status", "ACTIVE")}>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                    <option value="BLACKLISTED">Blacklisted</option>
                  </NativeSelect>
                </FormField>
              </FormGrid>

              <FormGrid>
                <FormField label="Contact person" htmlFor="contactName" error={error("contactName")}>
                  <Input
                    id="contactName"
                    name="contactName"
                    maxLength={120}
                    autoComplete="off"
                    defaultValue={value("contactName")}
                  />
                </FormField>
                <FormField label="Phone" htmlFor="phone" error={error("phone")}>
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    maxLength={40}
                    autoComplete="off"
                    defaultValue={value("phone")}
                    placeholder="+233 30 000 0000"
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
                    placeholder="orders@supplier.test"
                  />
                </FormField>
                <FormField label="TIN" htmlFor="tin" hint="Ghana Revenue Authority taxpayer number." error={error("tin")}>
                  <Input
                    id="tin"
                    name="tin"
                    maxLength={40}
                    autoComplete="off"
                    defaultValue={value("tin")}
                    placeholder="C0012345678"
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

              <FormGrid>
                <FormField label="City" htmlFor="city" error={error("city")}>
                  <Input id="city" name="city" maxLength={80} defaultValue={value("city")} />
                </FormField>
                <FormField label="Region" htmlFor="region" error={error("region")}>
                  <Input id="region" name="region" maxLength={80} defaultValue={value("region")} />
                </FormField>
              </FormGrid>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardCheck className="size-4 text-muted-foreground" aria-hidden />
                Trading terms
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormGrid>
                <FormField
                  label="Payment terms"
                  htmlFor="paymentTermsDays"
                  required
                  hint="Days after the invoice date before payment is due."
                  error={error("paymentTermsDays")}
                >
                  <Input
                    id="paymentTermsDays"
                    name="paymentTermsDays"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={365}
                    step={1}
                    required
                    className="tabular"
                    defaultValue={value("paymentTermsDays", "0")}
                  />
                </FormField>
              </FormGrid>

              <FormField label="Internal notes" htmlFor="notes" error={error("notes")}>
                <Textarea
                  id="notes"
                  name="notes"
                  rows={2}
                  maxLength={300}
                  defaultValue={value("notes")}
                  placeholder="Delivery schedule, account manager, special terms…"
                />
              </FormField>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Purchasing rules</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              <p>Only active suppliers can receive new purchase orders or deliveries.</p>
              <p>Blacklisting blocks all new purchasing but keeps historical orders and invoices.</p>
              <p>Payment terms decide the supplier invoice due date when goods are received.</p>
              <p>Supplier changes are written to the audit trail.</p>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <SubmitButton className="w-full" size="lg" pendingLabel="Saving supplier…">
              {mode === "edit" ? "Save changes" : "Add supplier"}
            </SubmitButton>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              render={
                <Link href={mode === "edit" && supplier ? `/suppliers/${supplier.id}` : "/suppliers"} />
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
