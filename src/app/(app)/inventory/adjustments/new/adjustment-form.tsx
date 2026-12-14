"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, Plus, Trash2 } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { SubmitButton } from "@/components/app/submit-button";
import { ADJUSTMENT_REASON_OPTIONS } from "@/lib/validation/inventory-control";
import { createStockAdjustmentAction } from "../../actions";

export type AdjustmentBatchOption = {
  id: string;
  label: string;
  productName: string;
  batchNumber: string;
  unit: string;
  location: string;
  status: string;
  availableQty: number;
};

type Row = { key: string; batchId: string; adjustedQty: string };

function newRow(): Row {
  return { key: Math.random().toString(36).slice(2), batchId: "", adjustedQty: "0" };
}

/**
 * Rebuild the line rows from an echoed submission so a validation error does
 * not wipe the batches the user already picked.
 */
function submittedRows(value: unknown): Row[] | null {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;

    const rows = parsed.flatMap((entry): Row[] => {
      if (typeof entry !== "object" || entry === null) return [];
      const record = entry as { batchId?: unknown; adjustedQty?: unknown };
      if (typeof record.batchId !== "string" || !record.batchId) return [];
      return [
        {
          key: Math.random().toString(36).slice(2),
          batchId: record.batchId,
          adjustedQty:
            typeof record.adjustedQty === "number" || typeof record.adjustedQty === "string"
              ? String(record.adjustedQty)
              : "0",
        },
      ];
    });

    return rows.length > 0 ? rows : null;
  } catch {
    return null;
  }
}

export function AdjustmentForm({ batches }: { batches: AdjustmentBatchOption[] }) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => createStockAdjustmentAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const reason = typeof submitted.reason === "string" ? submitted.reason : "EXPIRY_WRITE_OFF";
  const notes = typeof submitted.notes === "string" ? submitted.notes : "";

  const [rows, setRows] = useState<Row[]>(() => submittedRows(submitted.items) ?? [newRow()]);

  const error = (field: string) => state.errors?.[field]?.[0];

  const batchById = new Map(batches.map((batch) => [batch.id, batch]));

  const payload = JSON.stringify(
    rows
      .filter((row) => row.batchId)
      .map((row) => ({ batchId: row.batchId, adjustedQty: Number(row.adjustedQty || 0) })),
  );

  const updateRow = (key: string, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <form key={attempt} action={formAction} className="space-y-4">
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
        <Card>
          <CardHeader className="gap-1">
            <CardTitle>Batches to adjust</CardTitle>
            <p className="text-xs text-muted-foreground">
              Enter the quantity that is physically on the shelf after the write-off or correction.
              The difference from current stock becomes the adjustment.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {error("items") ? (
              <p className="text-xs text-destructive" role="alert">
                {error("items")}
              </p>
            ) : null}

            {rows.map((row, index) => {
              const selected = row.batchId ? batchById.get(row.batchId) : undefined;
              const target = Number(row.adjustedQty || 0);
              const delta = selected ? Math.round((target - selected.availableQty) * 1000) / 1000 : 0;

              return (
                <div
                  key={row.key}
                  className="space-y-2 rounded-lg border border-border p-3 sm:border-0 sm:p-0"
                >
                  <div className="grid gap-2 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
                    <div className="space-y-1.5">
                      <Label htmlFor={`batch-${row.key}`} className="text-xs">
                        Batch {index + 1}
                      </Label>
                      <NativeSelect
                        id={`batch-${row.key}`}
                        value={row.batchId}
                        onChange={(event) => {
                          const batch = batchById.get(event.target.value);
                          updateRow(row.key, {
                            batchId: event.target.value,
                            adjustedQty: batch ? String(batch.availableQty) : "0",
                          });
                        }}
                      >
                        <option value="">Choose a batch…</option>
                        {batches.map((batch) => (
                          <option key={batch.id} value={batch.id}>
                            {batch.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={`qty-${row.key}`} className="text-xs">
                        Counted qty
                      </Label>
                      <Input
                        id={`qty-${row.key}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.001"
                        value={row.adjustedQty}
                        onChange={(event) =>
                          updateRow(row.key, { adjustedQty: event.target.value })
                        }
                        className="tabular"
                      />
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove batch line ${index + 1}`}
                      disabled={rows.length === 1}
                      onClick={() =>
                        setRows((current) => current.filter((entry) => entry.key !== row.key))
                      }
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>

                  {selected ? (
                    <p className="text-xs text-muted-foreground">
                      On hand {selected.availableQty} {selected.unit} at {selected.location}.{" "}
                      <span
                        className={cn(
                          "font-medium",
                          delta < 0
                            ? "text-destructive"
                            : delta > 0
                              ? "text-success"
                              : "text-muted-foreground",
                        )}
                      >
                        Change {delta > 0 ? "+" : ""}
                        {delta} {selected.unit}
                      </span>
                      {selected.status !== "ACTIVE" ? ` · batch is ${selected.status.toLowerCase()}` : ""}
                    </p>
                  ) : null}
                </div>
              );
            })}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRows((current) => [...current, newRow()])}
            >
              <Plus className="size-4" aria-hidden />
              Add another batch
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Reason</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField label="Adjustment reason" htmlFor="reason" required error={error("reason")}>
                <NativeSelect id="reason" name="reason" defaultValue={reason}>
                  {ADJUSTMENT_REASON_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>

              <FormField
                label="Notes"
                htmlFor="notes"
                hint="Explain what happened. This is stored in the audit trail."
                error={error("notes")}
              >
                <Textarea
                  id="notes"
                  name="notes"
                  rows={3}
                  maxLength={300}
                  defaultValue={notes}
                  placeholder="e.g. 6 tablets crushed during shelving"
                />
              </FormField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Approval</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              <p>Your request is saved as pending and does not change stock.</p>
              <p>A manager or owner must approve it before the batch quantities and movement ledger are updated.</p>
              <p>Expired, quarantined and damaged batches can be written off but never reactivated by this form.</p>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <SubmitButton className="w-full" size="lg" pendingLabel="Submitting adjustment…">
              Submit for approval
            </SubmitButton>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              render={<Link href="/inventory/adjustments" />}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
