"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Save } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton } from "@/components/app/submit-button";
import { saveStockCountAction } from "../../actions";

export type CountSheetRow = {
  itemId: string;
  productName: string;
  unit: string;
  batchNumber: string;
  expiry: string;
  expected: number;
  counted: number | null;
};

export function CountSheet({ countId, rows }: { countId: string; rows: CountSheetRow[] }) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => saveStockCountAction(formData),
    initialActionState,
  );

  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((row) => [row.itemId, row.counted === null ? "" : String(row.counted)])),
  );

  const payload = JSON.stringify(
    rows.map((row) => {
      const raw = values[row.itemId] ?? "";
      return { itemId: row.itemId, countedQty: raw.trim() === "" ? null : Number(raw) };
    }),
  );

  const entered = Object.values(values).filter((value) => value.trim() !== "").length;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="countId" value={countId} />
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

      <Card>
        <CardHeader className="gap-1">
          <CardTitle>Count sheet</CardTitle>
          <p className="text-xs text-muted-foreground">
            {entered} of {rows.length} lines entered. Save as often as you like; stock is only
            changed after approval.
          </p>
        </CardHeader>
        <CardContent className="space-y-2">
          {rows.map((row) => {
            const raw = values[row.itemId] ?? "";
            const counted = raw.trim() === "" ? null : Number(raw);
            const variance =
              counted === null ? null : Math.round((counted - row.expected) * 1000) / 1000;

            return (
              <div
                key={row.itemId}
                className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_7rem_9rem] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{row.productName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {row.batchNumber} · exp {row.expiry} · expected {row.expected} {row.unit}
                  </p>
                </div>

                <div>
                  <label htmlFor={`counted-${row.itemId}`} className="sr-only">
                    Counted quantity for {row.productName} batch {row.batchNumber}
                  </label>
                  <Input
                    id={`counted-${row.itemId}`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.001"
                    placeholder={String(row.expected)}
                    value={raw}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, [row.itemId]: event.target.value }))
                    }
                    className="tabular h-10 text-base sm:text-sm"
                  />
                </div>

                <div className="text-xs sm:text-right">
                  {variance === null ? (
                    <span className="text-muted-foreground">Not counted</span>
                  ) : Math.abs(variance) < 0.0005 ? (
                    <span className="inline-flex items-center gap-1 text-success">
                      <CheckCircle2 className="size-3.5" aria-hidden />
                      Matches expected
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "font-medium",
                        variance < 0 ? "text-destructive" : "text-success",
                      )}
                    >
                      {variance > 0 ? "+" : ""}
                      {variance} {row.unit}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row">
        <SubmitButton
          name="intent"
          value="save"
          variant="outline"
          size="lg"
          pendingLabel="Saving…"
          className="sm:flex-1"
        >
          <Save className="size-4" aria-hidden />
          Save draft
        </SubmitButton>
        <SubmitButton
          name="intent"
          value="submit"
          size="lg"
          pendingLabel="Submitting…"
          className="sm:flex-1"
        >
          Submit for approval
        </SubmitButton>
        <Button variant="ghost" size="lg" render={<Link href="/inventory/counts" />}>
          Back to counts
        </Button>
      </div>
    </form>
  );
}
