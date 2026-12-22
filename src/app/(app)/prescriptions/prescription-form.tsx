"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ClipboardList, Plus, Stethoscope, Trash2, UserPlus } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { QuantityInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { ProductPicker } from "@/components/app/product-picker";
import { StatusBadge } from "@/components/app/status-badge";
import { SubmitButton } from "@/components/app/submit-button";
import {
  createPrescriptionAction,
  updatePrescriptionAction,
} from "./actions";

export type PrescriptionPatientOption = {
  id: string;
  firstName: string;
  lastName: string;
  reference: string;
  phone: string | null;
};

export type PrescriptionProductOption = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  sellingPrice: string;
  purchasePrice: string;
  prescriptionClass: string;
};

export type PrescriptionDefaults = {
  patientId: string;
  prescriberName: string;
  prescriberQualification: string;
  prescriberRegistration: string;
  prescriberContact: string;
  issuedAt: string;
  notes: string;
  lines: {
    productId: string;
    dosageInstructions: string;
    quantity: string;
    durationDays: string;
    refillsAllowed: string;
  }[];
};

type LineState = {
  key: number;
  productId: string;
  dosageInstructions: string;
  quantity: string;
  durationDays: string;
  refillsAllowed: string;
};

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function parseSubmittedLines(raw: unknown): LineState[] | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter(
        (entry): entry is Record<string, unknown> =>
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as { productId?: unknown }).productId === "string",
      )
      .map((entry, index) => ({
        key: index,
        productId: String(entry.productId ?? ""),
        dosageInstructions: String(entry.dosageInstructions ?? ""),
        quantity: String(entry.quantity ?? ""),
        durationDays: String(entry.durationDays ?? ""),
        refillsAllowed: String(entry.refillsAllowed ?? ""),
      }));
  } catch {
    return null;
  }
}

export function PrescriptionForm({
  mode,
  prescriptionId,
  patients,
  products,
  defaults,
}: {
  mode: "create" | "edit";
  prescriptionId?: string;
  patients: PrescriptionPatientOption[];
  products: PrescriptionProductOption[];
  defaults: PrescriptionDefaults;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) =>
      mode === "edit" ? updatePrescriptionAction(formData) : createPrescriptionAction(formData),
    initialActionState,
  );

  const attempt =
    typeof state.data?.__attempt === "string" ? (state.data.__attempt as string) : "initial";

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {prescriptionId ? <input type="hidden" name="id" value={prescriptionId} /> : null}

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <PrescriptionFields
        prescriptionId={prescriptionId}
        patients={patients}
        products={products}
        defaults={defaults}
        submitted={state.data}
        errors={state.errors}
      />
    </form>
  );
}

function PrescriptionFields({
  prescriptionId,
  patients,
  products,
  defaults,
  submitted,
  errors,
}: {
  prescriptionId?: string;
  patients: PrescriptionPatientOption[];
  products: PrescriptionProductOption[];
  defaults: PrescriptionDefaults;
  submitted: Record<string, unknown> | undefined;
  errors: Record<string, string[]> | undefined;
}) {
  const value = (key: string, fallback = "") =>
    typeof submitted?.[key] === "string" ? (submitted[key] as string) : fallback;

  const error = (field: string) => errors?.[field]?.[0];

  const echoedLines = parseSubmittedLines(submitted?.items);

  const startLines: LineState[] =
    echoedLines && echoedLines.length > 0
      ? echoedLines
      : defaults.lines.length > 0
        ? defaults.lines.map((line, index) => ({
            key: index,
            productId: line.productId,
            dosageInstructions: line.dosageInstructions,
            quantity: line.quantity,
            durationDays: line.durationDays,
            refillsAllowed: line.refillsAllowed,
          }))
        : [
            {
              key: 0,
              productId: "",
              dosageInstructions: "",
              quantity: "",
              durationDays: "",
              refillsAllowed: "0",
            },
          ];

  const [lines, setLines] = useState<LineState[]>(startLines);
  const nextKey = useRef(startLines.length);

  const productById = new Map(products.map((product) => [product.id, product]));

  function updateLine(key: number, patch: Partial<LineState>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function addLine() {
    setLines((current) => [
      ...current,
      {
        key: nextKey.current++,
        productId: "",
        dosageInstructions: "",
        quantity: "",
        durationDays: "",
        refillsAllowed: "0",
      },
    ]);
  }

  function removeLine(key: number) {
    setLines((current) => {
      if (current.length === 1) {
        return [
          {
            key: nextKey.current++,
            productId: "",
            dosageInstructions: "",
            quantity: "",
            durationDays: "",
            refillsAllowed: "0",
          },
        ];
      }
      return current.filter((line) => line.key !== key);
    });
  }

  const serialisedItems = JSON.stringify(
    lines
      .filter((line) => line.productId)
      .map((line) => ({
        productId: line.productId,
        dosageInstructions: line.dosageInstructions,
        quantityPrescribed: Number(line.quantity.replace(",", ".")) || 0,
        durationDays: line.durationDays ? Number(line.durationDays) : undefined,
        refillsAllowed: line.refillsAllowed ? Number(line.refillsAllowed) : 0,
      })),
  );

  const patientValue = value("patientId", defaults.patientId);
  const issuedAt = parseDate(value("issuedAt", defaults.issuedAt || isoToday()));
  const medicineCount = lines.filter((line) => line.productId).length;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Stethoscope className="size-4 text-muted-foreground" aria-hidden />
              Patient and prescriber
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              label="Patient"
              htmlFor="patientId"
              required
              hint="The patient must be registered before a prescription is captured."
              error={error("patientId")}
            >
              <NativeSelect id="patientId" name="patientId" defaultValue={patientValue} required>
                <option value="">Choose a patient</option>
                {patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.firstName} {patient.lastName} · {patient.reference}
                    {patient.phone ? ` · ${patient.phone}` : ""}
                  </option>
                ))}
              </NativeSelect>
            </FormField>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                render={<Link href="/patients/new" target="_blank" rel="noreferrer" />}
              >
                <UserPlus className="size-4" aria-hidden />
                Register a new patient
              </Button>
              <span className="text-xs text-muted-foreground">
                Opens in a new tab so this draft is kept.
              </span>
            </div>

            <FormGrid>
              <FormField
                label="Prescriber"
                htmlFor="prescriberName"
                required
                error={error("prescriberName")}
              >
                <Input
                  id="prescriberName"
                  name="prescriberName"
                  required
                  maxLength={120}
                  autoComplete="off"
                  placeholder="Dr. Ama Mensah"
                  defaultValue={value("prescriberName", defaults.prescriberName)}
                />
              </FormField>
              <FormField
                label="Qualification"
                htmlFor="prescriberQualification"
                hint="e.g. MBChB, MD"
                error={error("prescriberQualification")}
              >
                <Input
                  id="prescriberQualification"
                  name="prescriberQualification"
                  maxLength={120}
                  autoComplete="off"
                  defaultValue={value("prescriberQualification", defaults.prescriberQualification)}
                />
              </FormField>
            </FormGrid>

            <FormGrid>
              <FormField
                label="Council registration"
                htmlFor="prescriberRegistration"
                hint="MDC registration number, if shown."
                error={error("prescriberRegistration")}
              >
                <Input
                  id="prescriberRegistration"
                  name="prescriberRegistration"
                  maxLength={60}
                  autoComplete="off"
                  defaultValue={value("prescriberRegistration", defaults.prescriberRegistration)}
                />
              </FormField>
              <FormField
                label="Prescriber contact"
                htmlFor="prescriberContact"
                error={error("prescriberContact")}
              >
                <Input
                  id="prescriberContact"
                  name="prescriberContact"
                  maxLength={80}
                  autoComplete="off"
                  placeholder="Phone or facility"
                  defaultValue={value("prescriberContact", defaults.prescriberContact)}
                />
              </FormField>
            </FormGrid>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Date issued" htmlFor="issuedAt" required error={error("issuedAt")}>
                <DatePicker
                  name="issuedAt"
                  defaultValue={issuedAt}
                  placeholder="Choose the prescription date"
                />
              </FormField>
              <FormField label="Notes" htmlFor="notes" error={error("notes")}>
                <Textarea
                  id="notes"
                  name="notes"
                  rows={2}
                  maxLength={500}
                  defaultValue={value("notes", defaults.notes)}
                  placeholder="Diagnosis, special instructions…"
                />
              </FormField>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="size-4 text-muted-foreground" aria-hidden />
              Prescribed medicines
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <input type="hidden" name="items" value={serialisedItems} />

            {error("items") ? (
              <p className="text-xs text-destructive" role="alert">
                {error("items")}
              </p>
            ) : null}

            <ul className="space-y-3">
              {lines.map((line) => {
                const product = productById.get(line.productId);
                return (
                  <li key={line.key} className="rounded-lg border border-border p-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <ProductPicker
                          name={`product_${line.key}`}
                          products={products}
                          defaultValue={line.productId}
                          placeholder="Choose a medicine…"
                          onSelect={(selected) => {
                            updateLine(line.key, { productId: selected?.id ?? "" });
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => removeLine(line.key)}
                        aria-label="Remove medicine"
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>

                    {product && product.prescriptionClass !== "OTC" ? (
                      <div className="mt-2">
                        <StatusBadge status={product.prescriptionClass} />
                      </div>
                    ) : null}

                    <div className="mt-3 space-y-3">
                      <FormField
                        label="Dosage instructions"
                        htmlFor={`dosage_${line.key}`}
                        required={Boolean(line.productId)}
                      >
                        <Input
                          id={`dosage_${line.key}`}
                          name={`dosage_${line.key}`}
                          required={Boolean(line.productId)}
                          maxLength={200}
                          autoComplete="off"
                          placeholder="1 tablet twice daily after food"
                          defaultValue={line.dosageInstructions}
                          onChange={(event) =>
                            updateLine(line.key, { dosageInstructions: event.target.value })
                          }
                        />
                      </FormField>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <FormField
                          label="Quantity"
                          htmlFor={`quantity_${line.key}`}
                          required={Boolean(line.productId)}
                        >
                          <QuantityInput
                            name={`quantity_${line.key}`}
                            unit={product?.unit}
                            required={Boolean(line.productId)}
                            defaultValue={line.quantity}
                            onChange={(event) =>
                              updateLine(line.key, { quantity: event.target.value })
                            }
                          />
                        </FormField>
                        <FormField
                          label="Duration (days)"
                          htmlFor={`duration_${line.key}`}
                          hint="Optional"
                        >
                          <Input
                            id={`duration_${line.key}`}
                            name={`duration_${line.key}`}
                            type="number"
                            min={1}
                            max={365}
                            inputMode="numeric"
                            defaultValue={line.durationDays}
                            onChange={(event) =>
                              updateLine(line.key, { durationDays: event.target.value })
                            }
                          />
                        </FormField>
                        <FormField
                          label="Refills allowed"
                          htmlFor={`refills_${line.key}`}
                          hint="Recorded for future fills"
                        >
                          <Input
                            id={`refills_${line.key}`}
                            name={`refills_${line.key}`}
                            type="number"
                            min={0}
                            max={12}
                            inputMode="numeric"
                            defaultValue={line.refillsAllowed}
                            onChange={(event) =>
                              updateLine(line.key, { refillsAllowed: event.target.value })
                            }
                          />
                        </FormField>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <Button type="button" variant="outline" size="sm" onClick={addLine}>
              <Plus className="size-4" aria-hidden />
              Add medicine
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card size="sm">
          <CardContent className="space-y-2 pt-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Medicines</span>
              <span className="tabular font-medium">{medicineCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Patient</span>
              <span className="truncate text-right">
                {patients.find((patient) => patient.id === patientValue)?.reference ?? "—"}
              </span>
            </div>
            <p className="border-t border-border pt-2 text-xs text-muted-foreground">
              The prescription starts as <span className="font-medium">Received</span>. A pharmacist
              verifies it before dispensing.
            </p>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-2">
          <SubmitButton className="w-full" size="lg" pendingLabel="Saving prescription…">
            {prescriptionId ? "Save changes" : "Capture prescription"}
          </SubmitButton>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            render={
              <Link
                href={prescriptionId ? `/prescriptions/${prescriptionId}` : "/prescriptions"}
              />
            }
          >
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
