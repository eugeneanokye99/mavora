"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, PackagePlus, Plus, Trash2 } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput, QuantityInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { ProductPicker } from "@/components/app/product-picker";
import { SubmitButton } from "@/components/app/submit-button";
import {
  createPurchaseOrderAction,
  updatePurchaseOrderAction,
} from "./actions";

export type OrderSupplierOption = {
  id: string;
  name: string;
  code: string;
  paymentTermsDays: number;
};

export type OrderProductOption = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  sellingPrice: string;
  purchasePrice: string;
};

export type OrderDefaults = {
  supplierId: string;
  orderDate: string;
  expectedDate: string;
  notes: string;
  lines: { productId: string; quantity: string; unitCost: string }[];
};

type LineState = {
  key: number;
  productId: string;
  quantity: string;
  unitCost: string;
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
        (entry): entry is { productId: string; quantity: number; unitCost: number } =>
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as { productId?: unknown }).productId === "string",
      )
      .map((entry, index) => ({
        key: index,
        productId: entry.productId,
        quantity: String(entry.quantity ?? ""),
        unitCost: String(entry.unitCost ?? ""),
      }));
  } catch {
    return null;
  }
}

export function PurchaseOrderForm({
  mode,
  orderId,
  suppliers,
  products,
  defaults,
}: {
  mode: "create" | "edit";
  orderId?: string;
  suppliers: OrderSupplierOption[];
  products: OrderProductOption[];
  defaults: OrderDefaults;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) =>
      mode === "edit" ? updatePurchaseOrderAction(formData) : createPurchaseOrderAction(formData),
    initialActionState,
  );

  const attempt =
    typeof state.data?.__attempt === "string" ? (state.data.__attempt as string) : "initial";

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {orderId ? <input type="hidden" name="id" value={orderId} /> : null}

      {!state.ok && state.message ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <OrderFields
        mode={mode}
        suppliers={suppliers}
        products={products}
        defaults={defaults}
        submitted={state.data}
      />
    </form>
  );
}

function OrderFields({
  mode,
  suppliers,
  products,
  defaults,
  submitted,
}: {
  mode: "create" | "edit";
  suppliers: OrderSupplierOption[];
  products: OrderProductOption[];
  defaults: OrderDefaults;
  submitted: Record<string, unknown> | undefined;
}) {
  const value = (key: string, fallback = "") =>
    typeof submitted?.[key] === "string" ? (submitted[key] as string) : fallback;

  const echoedLines = parseSubmittedLines(submitted?.items);

  const startLines: LineState[] =
    echoedLines && echoedLines.length > 0
      ? echoedLines
      : defaults.lines.length > 0
        ? defaults.lines.map((line, index) => ({
            key: index,
            productId: line.productId,
            quantity: line.quantity,
            unitCost: line.unitCost,
          }))
        : [{ key: 0, productId: "", quantity: "", unitCost: "" }];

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
      { key: nextKey.current++, productId: "", quantity: "", unitCost: "" },
    ]);
  }

  function removeLine(key: number) {
    setLines((current) => {
      if (current.length === 1) {
        return [
          { key: nextKey.current++, productId: "", quantity: "", unitCost: "" },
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
        quantity: Number(line.quantity.replace(",", ".")) || 0,
        unitCost: Number(line.unitCost.replace(",", ".")) || 0,
      })),
  );

  const total = lines.reduce((sum, line) => {
    if (!line.productId) return sum;
    const quantity = Number(line.quantity.replace(",", ".")) || 0;
    const unitCost = Number(line.unitCost.replace(",", ".")) || 0;
    return sum + quantity * unitCost;
  }, 0);

  const orderDate = parseDate(value("orderDate", defaults.orderDate || isoToday()));
  const expectedDate = parseDate(value("expectedDate", defaults.expectedDate));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackagePlus className="size-4 text-muted-foreground" aria-hidden />
              Order lines
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <input type="hidden" name="items" value={serialisedItems} />

            <ul className="space-y-3">
              {lines.map((line) => {
                const product = productById.get(line.productId);
                const quantity = Number(line.quantity.replace(",", ".")) || 0;
                const unitCost = Number(line.unitCost.replace(",", ".")) || 0;

                return (
                  <li key={line.key} className="rounded-lg border border-border p-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <ProductPicker
                          name={`product_${line.key}`}
                          products={products}
                          defaultValue={line.productId}
                          placeholder="Choose a product…"
                          onSelect={(selected) => {
                            updateLine(line.key, {
                              productId: selected?.id ?? "",
                              unitCost: selected
                                ? Number(selected.purchasePrice).toFixed(2)
                                : line.unitCost,
                            });
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => removeLine(line.key)}
                        aria-label="Remove order line"
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <FormField label="Quantity" htmlFor={`quantity_${line.key}`}>
                        <QuantityInput
                          name={`quantity_${line.key}`}
                          unit={product?.unit}
                          placeholder="0"
                          defaultValue={line.quantity}
                          onChange={(event) =>
                            updateLine(line.key, { quantity: event.target.value })
                          }
                        />
                      </FormField>
                      <FormField label="Unit cost" htmlFor={`unitCost_${line.key}`}>
                        <MoneyInput
                          key={`cost_${line.key}_${line.productId || "none"}`}
                          name={`unitCost_${line.key}`}
                          defaultValue={line.unitCost}
                          onChange={(event) =>
                            updateLine(line.key, { unitCost: event.target.value })
                          }
                        />
                      </FormField>
                      <div className="space-y-1.5">
                        <span className="text-sm font-medium">Line total</span>
                        <p className="tabular flex h-9 items-center rounded-lg bg-muted/60 px-2.5 text-sm">
                          {formatMoney(quantity * unitCost)}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <Button type="button" variant="outline" size="sm" onClick={addLine}>
              <Plus className="size-4" aria-hidden />
              Add line
            </Button>

            <p className="text-xs text-muted-foreground">
              Unit cost is what you expect to pay the supplier. Totals are recalculated by the
              server when the order is saved.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Order details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField label="Supplier" htmlFor="supplierId" required>
              <NativeSelect
                id="supplierId"
                name="supplierId"
                defaultValue={value("supplierId", defaults.supplierId)}
                required
              >
                <option value="">Choose a supplier</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name} ({supplier.code})
                  </option>
                ))}
              </NativeSelect>
            </FormField>

            <FormField label="Order date" htmlFor="orderDate" required>
              <DatePicker name="orderDate" defaultValue={orderDate} placeholder="Choose order date" />
            </FormField>

            <FormField
              label="Expected delivery"
              htmlFor="expectedDate"
              hint="Optional. Used to plan receiving."
            >
              <DatePicker
                name="expectedDate"
                defaultValue={expectedDate}
                placeholder="Not scheduled"
                clearable
              />
            </FormField>

            <FormField label="Notes" htmlFor="notes">
              <Textarea
                id="notes"
                name="notes"
                rows={3}
                maxLength={300}
                defaultValue={value("notes", defaults.notes)}
                placeholder="Delivery instructions, agreed prices…"
              />
            </FormField>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent className="space-y-2 pt-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular">{formatMoney(total)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Tax</span>
              <span className="tabular text-muted-foreground">GH₵0.00</span>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-2 font-medium">
              <span>Order total</span>
              <span className="tabular">{formatMoney(total)}</span>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-2">
          <SubmitButton className="w-full" size="lg" pendingLabel="Saving order…">
            {mode === "edit" ? "Save changes" : "Save draft order"}
          </SubmitButton>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            render={<Link href="/purchase-orders" />}
          >
            Cancel
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Saved orders stay in draft until you submit them for approval.
          </p>
        </div>
      </div>
    </div>
  );
}
