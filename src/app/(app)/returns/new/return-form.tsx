"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, RotateCcw, ShieldAlert } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney, formatQuantity } from "@/lib/format";
import {
  RETURN_DISPOSITIONS,
  RETURN_DISPOSITION_HINTS,
  RETURN_DISPOSITION_LABELS,
  SALES_RETURN_REASONS,
  SALES_RETURN_REASON_LABELS,
  type ReturnDisposition,
  type SalesReturnReason,
} from "@/lib/validation/returns";
import {
  SALE_PAYMENT_METHODS,
  SALE_PAYMENT_METHOD_LABELS,
  type SalePaymentMethod,
} from "@/lib/validation/sale";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { SubmitButton } from "@/components/app/submit-button";
import { createSalesReturnAction } from "../actions";

export type ReturnFormLine = {
  saleItemId: string;
  description: string;
  sku: string;
  unit: string;
  sold: number;
  returned: number;
  remaining: number;
  unitRefund: number;
};

type Row = {
  saleItemId: string;
  quantity: string;
  disposition: ReturnDisposition;
  condition: string;
};

export function ReturnForm({
  saleId,
  saleNumber,
  customerName,
  balanceDue,
  lines,
}: {
  saleId: string;
  saleNumber: string;
  customerName: string;
  balanceDue: number;
  lines: ReturnFormLine[];
}) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => createSalesReturnAction(formData),
    initialActionState,
  );

  const [reason, setReason] = useState<SalesReturnReason>("WRONG_ITEM");
  const [method, setMethod] = useState<SalePaymentMethod>("CASH");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>(() =>
    lines.map((line) => ({
      saleItemId: line.saleItemId,
      quantity: "",
      disposition: "RESTOCK",
      condition: "",
    })),
  );

  const lineById = new Map(lines.map((line) => [line.saleItemId, line]));
  const error = (field: string) => state.errors?.[field]?.[0];

  const updateRow = (saleItemId: string, patch: Partial<Row>) =>
    setRows((current) =>
      current.map((row) => (row.saleItemId === saleItemId ? { ...row, ...patch } : row)),
    );

  const selected = rows.filter((row) => Number(row.quantity) > 0);
  const refundTotal = selected.reduce((sum, row) => {
    const line = lineById.get(row.saleItemId);
    if (!line) return sum;
    return sum + Math.round(Number(row.quantity) * line.unitRefund * 100) / 100;
  }, 0);

  const creditedToAccount = Math.min(refundTotal, Math.max(0, balanceDue));
  const cashRefund = Math.max(0, Math.round((refundTotal - creditedToAccount) * 100) / 100);

  const payload = JSON.stringify(
    selected.map((row) => ({
      saleItemId: row.saleItemId,
      quantity: Number(row.quantity),
      disposition: row.disposition,
      condition: row.condition.trim() || undefined,
    })),
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="saleId" value={saleId} />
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
            <CardHeader className="gap-1">
              <CardTitle>Items coming back</CardTitle>
              <p className="text-xs text-muted-foreground">
                Return against sale{" "}
                <Link href={`/sales/${saleId}`} className="font-mono text-foreground hover:text-primary">
                  {saleNumber}
                </Link>{" "}
                for {customerName}. Enter the quantity for each line and decide where it goes.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {error("items") ? (
                <p className="text-xs text-destructive" role="alert">
                  {error("items")}
                </p>
              ) : null}

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-xs tracking-wide text-muted-foreground uppercase">
                      <th className="px-3 py-2 text-left font-medium">Item</th>
                      <th className="px-3 py-2 text-right font-medium">Sold</th>
                      <th className="px-3 py-2 text-right font-medium">Returned</th>
                      <th className="px-3 py-2 text-left font-medium">Return qty</th>
                      <th className="px-3 py-2 text-left font-medium">Disposition</th>
                      <th className="px-3 py-2 text-right font-medium">Est. refund</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => {
                      const row = rows.find((entry) => entry.saleItemId === line.saleItemId);
                      const quantity = Number(row?.quantity ?? 0);
                      const estimate = Math.round(quantity * line.unitRefund * 100) / 100;

                      return (
                        <tr key={line.saleItemId} className="border-b border-border/60 align-top">
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-foreground">{line.description}</p>
                            <p className="text-xs text-muted-foreground">
                              {line.sku} · {formatMoney(line.unitRefund)} per {line.unit}
                            </p>
                            <Input
                              value={row?.condition ?? ""}
                              onChange={(event) =>
                                updateRow(line.saleItemId, { condition: event.target.value })
                              }
                              placeholder="Condition note (optional)"
                              maxLength={400}
                              className="mt-1.5 h-8 text-xs"
                              aria-label={`Condition for ${line.description}`}
                            />
                          </td>
                          <td className="tabular px-3 py-2.5 text-right text-muted-foreground">
                            {formatQuantity(line.sold)}
                          </td>
                          <td className="tabular px-3 py-2.5 text-right text-muted-foreground">
                            {formatQuantity(line.returned)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1">
                              <Input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                max={line.remaining}
                                step="0.001"
                                value={row?.quantity ?? ""}
                                onChange={(event) =>
                                  updateRow(line.saleItemId, { quantity: event.target.value })
                                }
                                placeholder="0"
                                className="tabular h-9 w-24"
                                aria-label={`Return quantity for ${line.description}`}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  updateRow(line.saleItemId, {
                                    quantity: String(line.remaining),
                                  })
                                }
                              >
                                All
                              </Button>
                            </div>
                            <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                              Max {formatQuantity(line.remaining)}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <NativeSelect
                              value={row?.disposition ?? "RESTOCK"}
                              onChange={(event) =>
                                updateRow(line.saleItemId, {
                                  disposition: event.target.value as ReturnDisposition,
                                })
                              }
                              className="h-9 min-w-40 text-xs"
                              aria-label={`Disposition for ${line.description}`}
                            >
                              {RETURN_DISPOSITIONS.map((disposition) => (
                                <option key={disposition} value={disposition}>
                                  {RETURN_DISPOSITION_LABELS[disposition]}
                                </option>
                              ))}
                            </NativeSelect>
                          </td>
                          <td className="tabular px-3 py-2.5 text-right font-medium">
                            {estimate > 0 ? formatMoney(estimate) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                Expired, damaged or already quarantined batches are forced into quarantine even if
                you pick restock. Dispose never adds anything back to stock.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="gap-1">
              <CardTitle>Why are the goods coming back?</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <FormField label="Reason" htmlFor="reason" required error={error("reason")}>
                <NativeSelect
                  id="reason"
                  name="reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value as SalesReturnReason)}
                >
                  {SALES_RETURN_REASONS.map((entry) => (
                    <option key={entry} value={entry}>
                      {SALES_RETURN_REASON_LABELS[entry]}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>

              <FormField
                label="Refund method"
                htmlFor="refundMethod"
                hint={
                  cashRefund > 0
                    ? `Only the ${formatMoney(cashRefund)} not absorbed by account credit is paid out.`
                    : "Account credit covers the whole refund, so no cash leaves the drawer."
                }
                error={error("refundMethod")}
              >
                <NativeSelect
                  id="refundMethod"
                  name="refundMethod"
                  value={method}
                  onChange={(event) => setMethod(event.target.value as SalePaymentMethod)}
                  disabled={cashRefund <= 0}
                >
                  {SALE_PAYMENT_METHODS.map((entry) => (
                    <option key={entry} value={entry}>
                      {SALE_PAYMENT_METHOD_LABELS[entry]}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>

              <FormField
                label="Notes"
                htmlFor="notes"
                className="sm:col-span-2"
                error={error("notes")}
              >
                <Textarea
                  id="notes"
                  name="notes"
                  rows={2}
                  maxLength={400}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Anything the next person should know about this return."
                />
              </FormField>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="lg:sticky lg:top-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <RotateCcw className="size-4 text-muted-foreground" aria-hidden />
                Refund summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Lines selected</span>
                <span className="tabular">{selected.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Refund value</span>
                <span className="tabular font-medium">{formatMoney(refundTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Credited to account</span>
                <span className="tabular">{formatMoney(creditedToAccount)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="text-muted-foreground">Cash / MoMo back</span>
                <span className="tabular font-heading text-base font-semibold">
                  {formatMoney(cashRefund)}
                </span>
              </div>

              {refundTotal > 0 ? (
                <div className="rounded-lg border border-info/20 bg-info/10 px-3 py-2 text-xs text-info">
                  Outstanding balance on this sale: {formatMoney(balanceDue)}. The refund clears
                  that first; anything left is paid out using the selected method.
                </div>
              ) : null}

              <SubmitButton className="w-full" pendingLabel="Processing return…" disabled={selected.length === 0}>
                <RotateCcw className="size-4" aria-hidden />
                Process return
              </SubmitButton>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                render={<Link href={`/sales/${saleId}`} />}
              >
                Back to sale
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2 pt-5 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Where returned stock goes</p>
              {RETURN_DISPOSITIONS.map((disposition) => (
                <p key={disposition}>
                  <span className="font-medium text-foreground">
                    {RETURN_DISPOSITION_LABELS[disposition]}:
                  </span>{" "}
                  {RETURN_DISPOSITION_HINTS[disposition]}
                </p>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
