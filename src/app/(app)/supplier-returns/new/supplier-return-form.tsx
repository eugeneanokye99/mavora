"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, Plus, Trash2 } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney, formatQuantity } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { SubmitButton } from "@/components/app/submit-button";
import { createSupplierReturnAction } from "../actions";

export type SupplierReturnSupplier = { id: string; name: string; code: string };

export type SupplierReturnBatch = {
  id: string;
  supplierId: string;
  supplierName: string;
  productName: string;
  sku: string;
  batchNumber: string;
  unit: string;
  availableQty: number;
  unitCost: number;
  expiryLabel: string;
  locationName: string;
};

type Row = { key: string; batchId: string; quantity: string };

function newRow(): Row {
  return { key: Math.random().toString(36).slice(2), batchId: "", quantity: "" };
}

export function SupplierReturnForm({
  suppliers,
  batches,
  defaultSupplierId,
}: {
  suppliers: SupplierReturnSupplier[];
  batches: SupplierReturnBatch[];
  defaultSupplierId?: string;
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => createSupplierReturnAction(formData),
    initialActionState,
  );

  const [supplierId, setSupplierId] = useState(
    defaultSupplierId && suppliers.some((supplier) => supplier.id === defaultSupplierId)
      ? defaultSupplierId
      : (suppliers[0]?.id ?? ""),
  );
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<Row[]>([newRow()]);

  const error = (field: string) => state.errors?.[field]?.[0];

  const supplierBatches = batches.filter((batch) => batch.supplierId === supplierId);
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));

  const updateRow = (key: string, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const selected = rows.filter((row) => row.batchId && Number(row.quantity) > 0);
  const total = selected.reduce((sum, row) => {
    const batch = batchById.get(row.batchId);
    return sum + (batch ? Math.round(Number(row.quantity) * batch.unitCost * 100) / 100 : 0);
  }, 0);

  const payload = JSON.stringify(
    selected.map((row) => ({ batchId: row.batchId, quantity: Number(row.quantity) })),
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="supplierId" value={supplierId} />
      <input type="hidden" name="items" value={payload} />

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
              <CardTitle>Supplier & batches</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField label="Supplier" htmlFor="supplier" required error={error("supplierId")}>
                <NativeSelect
                  id="supplier"
                  value={supplierId}
                  onChange={(event) => {
                    setSupplierId(event.target.value);
                    setRows([newRow()]);
                  }}
                >
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name} ({supplier.code})
                    </option>
                  ))}
                </NativeSelect>
              </FormField>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">Batches going back</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRows((current) => [...current, newRow()])}
                  >
                    <Plus className="size-4" aria-hidden />
                    Add batch
                  </Button>
                </div>

                {error("items") ? (
                  <p className="text-xs text-destructive" role="alert">
                    {error("items")}
                  </p>
                ) : null}

                {supplierBatches.length === 0 ? (
                  <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                    This supplier has no stock on hand to return.
                  </p>
                ) : (
                  rows.map((row, index) => {
                    const batch = batchById.get(row.batchId);
                    const others = new Set(
                      rows
                        .filter((entry) => entry.key !== row.key && entry.batchId)
                        .map((entry) => entry.batchId),
                    );

                    return (
                      <div
                        key={row.key}
                        className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_8rem_auto]"
                      >
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground" htmlFor={`batch-${row.key}`}>
                            Batch {index + 1}
                          </label>
                          <NativeSelect
                            id={`batch-${row.key}`}
                            value={row.batchId}
                            onChange={(event) =>
                              updateRow(row.key, { batchId: event.target.value })
                            }
                          >
                            <option value="">Choose a batch…</option>
                            {supplierBatches
                              .filter((entry) => !others.has(entry.id))
                              .map((entry) => (
                                <option key={entry.id} value={entry.id}>
                                  {entry.productName} · {entry.batchNumber} · exp {entry.expiryLabel}{" "}
                                  · {formatQuantity(entry.availableQty)} {entry.unit} left
                                </option>
                              ))}
                          </NativeSelect>
                          {batch ? (
                            <p className="text-[0.7rem] text-muted-foreground">
                              {batch.sku} · {batch.locationName} · cost {formatMoney(batch.unitCost)}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground" htmlFor={`qty-${row.key}`}>
                            Quantity
                          </label>
                          <Input
                            id={`qty-${row.key}`}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.001"
                            max={batch?.availableQty}
                            value={row.quantity}
                            onChange={(event) =>
                              updateRow(row.key, { quantity: event.target.value })
                            }
                            placeholder="0"
                            className="tabular"
                          />
                        </div>

                        <div className="flex items-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() =>
                              setRows((current) =>
                                current.length === 1
                                  ? [newRow()]
                                  : current.filter((entry) => entry.key !== row.key),
                              )
                            }
                            aria-label="Remove line"
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <FormField
                label="Reason"
                htmlFor="reason"
                required
                hint="For example: short expiry, damaged in transit or wrong item delivered."
                error={error("reason")}
              >
                <Textarea
                  id="reason"
                  name="reason"
                  rows={2}
                  maxLength={300}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  required
                />
              </FormField>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="lg:sticky lg:top-4">
            <CardHeader>
              <CardTitle>Draft summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Batches</span>
                <span className="tabular">{selected.length}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="text-muted-foreground">Cost value</span>
                <span className="tabular font-heading text-base font-semibold">
                  {formatMoney(total)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Saving creates a draft. Stock is only reduced when the return is completed from its
                detail page, so you can still correct the lines.
              </p>
              <SubmitButton
                className="w-full"
                pendingLabel="Saving draft…"
                disabled={selected.length === 0 || !supplierId}
              >
                Save draft return
              </SubmitButton>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                render={<Link href="/supplier-returns" />}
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
