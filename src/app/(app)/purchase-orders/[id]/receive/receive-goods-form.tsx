"use client";

import { useActionState, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, PackageCheck, ScanLine } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput, QuantityInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { SubmitButton } from "@/components/app/submit-button";
import { receiveGoodsAction } from "../../actions";

export type ReceiptLineOption = {
  purchaseOrderItemId: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  ordered: number;
  received: number;
  remaining: number;
  unitCost: string;
  sellingPrice: string;
};

export type ReceiptLocationOption = {
  id: string;
  name: string;
  isSellable: boolean;
  isDefault: boolean;
};

type RowState = {
  purchaseOrderItemId: string;
  productName: string;
  unit: string;
  remaining: number;
  quantity: string;
  rejectedQuantity: string;
  batchNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  unitCost: string;
  sellingPrice: string;
};

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function toIso(date: Date | undefined): string {
  return date ? date.toISOString().slice(0, 10) : "";
}

function amount(value: string): number {
  return Number(value.replace(",", ".")) || 0;
}

function buildRows(
  options: ReceiptLineOption[],
  submitted: Record<string, unknown> | undefined,
): RowState[] {
  const fallback = options.map<RowState>((option) => ({
    purchaseOrderItemId: option.purchaseOrderItemId,
    productName: option.productName,
    unit: option.unit,
    remaining: option.remaining,
    quantity: "0",
    rejectedQuantity: "0",
    batchNumber: "",
    manufacturingDate: "",
    expiryDate: "",
    unitCost: option.unitCost,
    sellingPrice: option.sellingPrice,
  }));

  const raw = submitted?.lines;
  if (typeof raw !== "string" || !raw.trim()) return fallback;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;

    const byId = new Map(fallback.map((row) => [row.purchaseOrderItemId, row]));

    return parsed.map((entry) => {
      const record = entry as Record<string, unknown>;
      const base = byId.get(String(record.purchaseOrderItemId ?? ""));
      if (!base) return null;

      return {
        ...base,
        quantity: String(record.quantity ?? "0"),
        rejectedQuantity: String(record.rejectedQuantity ?? "0"),
        batchNumber: String(record.batchNumber ?? ""),
        manufacturingDate: String(record.manufacturingDate ?? ""),
        expiryDate: String(record.expiryDate ?? ""),
        unitCost: String(record.unitCost ?? base.unitCost),
        sellingPrice: String(record.sellingPrice ?? base.sellingPrice),
      };
    }).filter((row): row is RowState => row !== null);
  } catch {
    return fallback;
  }
}

export function ReceiveGoodsForm({
  orderId,
  orderNumber,
  supplierName,
  paymentTermsDays,
  lines,
  locations,
  defaultLocationId,
  invoiceToday,
}: {
  orderId: string;
  orderNumber: string;
  supplierName: string;
  paymentTermsDays: number;
  lines: ReceiptLineOption[];
  locations: ReceiptLocationOption[];
  defaultLocationId: string;
  invoiceToday: string;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => receiveGoodsAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const value = (key: string, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : fallback;

  return (
    <ReceiptFields
      key={attempt}
      formAction={formAction}
      serverError={!state.ok ? state.message : undefined}
      orderId={orderId}
      orderNumber={orderNumber}
      supplierName={supplierName}
      paymentTermsDays={paymentTermsDays}
      lines={lines}
      locations={locations}
      defaultLocationId={value("locationId", defaultLocationId)}
      invoiceToday={value("invoiceDate", invoiceToday)}
      invoiceNumber={value("invoiceNumber")}
      notes={value("notes")}
      submitted={state.data}
    />
  );
}

function ReceiptFields({
  formAction,
  serverError,
  orderId,
  orderNumber,
  supplierName,
  paymentTermsDays,
  lines,
  locations,
  defaultLocationId,
  invoiceToday,
  invoiceNumber,
  notes,
  submitted,
}: {
  formAction: (formData: FormData) => void;
  serverError: string | undefined;
  orderId: string;
  orderNumber: string;
  supplierName: string;
  paymentTermsDays: number;
  lines: ReceiptLineOption[];
  locations: ReceiptLocationOption[];
  defaultLocationId: string;
  invoiceToday: string;
  invoiceNumber: string;
  notes: string;
  submitted: Record<string, unknown> | undefined;
}) {
  const [rows, setRows] = useState<RowState[]>(() => buildRows(lines, submitted));
  const [formError, setFormError] = useState<string | null>(null);
  // The quantity inputs are uncontrolled, so remount them when "Receive all
  // remaining" replaces their values (a changed defaultValue is otherwise ignored).
  const [quantityRevision, setQuantityRevision] = useState(0);

  function updateRow(index: number, patch: Partial<RowState>) {
    setRows((current) =>
      current.map((row, position) => (position === index ? { ...row, ...patch } : row)),
    );
  }

  function receiveAll() {
    setRows((current) =>
      current.map((row) => ({ ...row, quantity: String(row.remaining) })),
    );
    setQuantityRevision((revision) => revision + 1);
  }

  const acceptedTotal = rows.reduce(
    (sum, row) => sum + Math.max(0, amount(row.quantity) - amount(row.rejectedQuantity)),
    0,
  );
  const goodsValue = rows.reduce((sum, row) => {
    const accepted = Math.max(0, amount(row.quantity) - amount(row.rejectedQuantity));
    return sum + accepted * amount(row.unitCost);
  }, 0);

  const serialisedLines = JSON.stringify(
    rows.map((row) => ({
      purchaseOrderItemId: row.purchaseOrderItemId,
      quantity: amount(row.quantity),
      rejectedQuantity: amount(row.rejectedQuantity),
      batchNumber: row.batchNumber.trim() || undefined,
      manufacturingDate: row.manufacturingDate || undefined,
      expiryDate: row.expiryDate || undefined,
      unitCost: amount(row.unitCost),
      sellingPrice: amount(row.sellingPrice),
    })),
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const problems: string[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (acceptedTotal <= 0) {
      problems.push("Enter a received quantity for at least one line.");
    }

    for (const row of rows) {
      const quantity = amount(row.quantity);
      const rejected = amount(row.rejectedQuantity);
      const accepted = quantity - rejected;

      if (rejected > quantity) {
        problems.push(`Rejected quantity cannot exceed received quantity for ${row.productName}.`);
        continue;
      }
      if (accepted <= 0) continue;

      if (!row.batchNumber.trim()) {
        problems.push(`Enter the batch number for ${row.productName}.`);
      }
      if (!row.expiryDate) {
        problems.push(`Choose the expiry date for ${row.productName}.`);
      } else {
        const expiry = parseDate(row.expiryDate);
        if (!expiry) {
          problems.push(`The expiry date for ${row.productName} is not valid.`);
        } else if (expiry <= today) {
          problems.push(`The batch for ${row.productName} is already expired.`);
        }
      }
    }

    if (problems.length > 0) {
      event.preventDefault();
      setFormError(problems[0]);
      return;
    }

    setFormError(null);
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="purchaseOrderId" value={orderId} />

      {serverError ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{serverError}</p>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {formError ? (
            <div
              className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>{formError}</p>
            </div>
          ) : null}

          <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <PackageCheck className="size-4 text-muted-foreground" aria-hidden />
                Delivery lines
              </CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={receiveAll}>
                <ScanLine className="size-4" aria-hidden />
                Receive all remaining
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <input type="hidden" name="lines" value={serialisedLines} />

            {rows.map((row, index) => {
              const accepted = Math.max(
                0,
                amount(row.quantity) - amount(row.rejectedQuantity),
              );

              return (
                <div key={row.purchaseOrderItemId} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-1">
                    <p className="text-sm font-medium text-foreground">{row.productName}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.remaining} {row.unit} remaining
                    </p>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <FormField label="Received qty" htmlFor={`quantity_${index}`}>
                      <QuantityInput
                        key={`quantity_${index}_${quantityRevision}`}
                        name={`quantity_${index}`}
                        unit={row.unit}
                        defaultValue={row.quantity}
                        onChange={(event) => updateRow(index, { quantity: event.target.value })}
                      />
                    </FormField>
                    <FormField label="Rejected qty" htmlFor={`rejected_${index}`} hint="Damaged or short-dated units.">
                      <QuantityInput
                        name={`rejected_${index}`}
                        unit={row.unit}
                        defaultValue={row.rejectedQuantity}
                        onChange={(event) =>
                          updateRow(index, { rejectedQuantity: event.target.value })
                        }
                      />
                    </FormField>
                    <div className="space-y-1.5">
                      <span className="text-sm font-medium">Accepted</span>
                      <p className="tabular flex h-9 items-center rounded-lg bg-muted/60 px-2.5 text-sm">
                        {accepted} {row.unit}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <FormField label="Batch number" htmlFor={`batch_${index}`} required={accepted > 0}>
                      <Input
                        id={`batch_${index}`}
                        name={`batch_${index}`}
                        maxLength={60}
                        autoComplete="off"
                        placeholder="From the pack or invoice"
                        defaultValue={row.batchNumber}
                        onChange={(event) =>
                          updateRow(index, { batchNumber: event.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="Expiry date" htmlFor={`expiry_${index}`} required={accepted > 0}>
                      <DatePicker
                        name={`expiry_${index}`}
                        placeholder="Choose expiry date"
                        defaultValue={parseDate(row.expiryDate)}
                        onChange={(date) => updateRow(index, { expiryDate: toIso(date) })}
                      />
                    </FormField>
                    <FormField label="Manufacturing date" htmlFor={`mfg_${index}`}>
                      <DatePicker
                        name={`mfg_${index}`}
                        placeholder="Optional"
                        clearable
                        defaultValue={parseDate(row.manufacturingDate)}
                        onChange={(date) => updateRow(index, { manufacturingDate: toIso(date) })}
                      />
                    </FormField>
                    <div className="grid grid-cols-2 gap-3">
                      <FormField label="Unit cost" htmlFor={`cost_${index}`}>
                        <MoneyInput
                          name={`cost_${index}`}
                          defaultValue={row.unitCost}
                          onChange={(event) => updateRow(index, { unitCost: event.target.value })}
                        />
                      </FormField>
                      <FormField label="Selling price" htmlFor={`price_${index}`}>
                        <MoneyInput
                          name={`price_${index}`}
                          defaultValue={row.sellingPrice}
                          onChange={(event) =>
                            updateRow(index, { sellingPrice: event.target.value })
                          }
                        />
                      </FormField>
                    </div>
                  </div>

                  <p className="mt-2 text-right text-xs text-muted-foreground">
                    Accepted value{" "}
                    <span className="tabular font-medium text-foreground">
                      {formatMoney(accepted * amount(row.unitCost))}
                    </span>
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Delivery details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{orderNumber}</span> · {supplierName}
            </p>

            <FormField label="Stock location" htmlFor="locationId" required>
              <NativeSelect id="locationId" name="locationId" defaultValue={defaultLocationId}>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                    {location.isSellable ? "" : " (not sellable)"}
                  </option>
                ))}
              </NativeSelect>
            </FormField>

            <FormField
              label="Supplier invoice number"
              htmlFor="invoiceNumber"
              hint="Leave blank if the invoice arrives later."
            >
              <Input
                id="invoiceNumber"
                name="invoiceNumber"
                maxLength={80}
                autoComplete="off"
                defaultValue={invoiceNumber}
              />
            </FormField>

            <FormField label="Invoice date" htmlFor="invoiceDate">
              <DatePicker
                name="invoiceDate"
                placeholder="Defaults to today"
                defaultValue={parseDate(invoiceToday)}
              />
            </FormField>

            <FormField label="Receipt notes" htmlFor="notes">
              <Textarea
                id="notes"
                name="notes"
                rows={2}
                maxLength={300}
                defaultValue={notes}
                placeholder="Condition of goods, delivery note number…"
              />
            </FormField>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent className="space-y-2 pt-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Accepted units</span>
              <span className="tabular">{acceptedTotal}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Goods value</span>
              <span className="tabular">{formatMoney(goodsValue)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-2 text-sm font-medium">
              <span>Invoice to open</span>
              <span className="tabular">{formatMoney(goodsValue)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Due {paymentTermsDays === 0 ? "on delivery" : `${paymentTermsDays} days after the invoice date`}.
            </p>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-2">
          <SubmitButton className="w-full" size="lg" pendingLabel="Receiving goods…">
            Complete receipt
          </SubmitButton>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            render={<Link href={`/purchase-orders/${orderId}`} />}
          >
            Cancel
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Receiving writes stock movements and cannot be edited afterwards.
          </p>
        </div>
      </div>
      </div>
    </form>
  );
}
