"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, ClipboardList, Info } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { SubmitButton } from "@/components/app/submit-button";
import { startStockCountAction } from "../../actions";

export type CountLocationOption = {
  id: string;
  name: string;
  type: string;
  isDefault: boolean;
  batchCount: number;
};

export function StartCountForm({ locations }: { locations: CountLocationOption[] }) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => startStockCountAction(formData),
    initialActionState,
  );

  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const locationId =
    typeof submitted.locationId === "string"
      ? submitted.locationId
      : (locations.find((location) => location.isDefault)?.id ?? "");
  const notes = typeof submitted.notes === "string" ? submitted.notes : "";

  const error = (field: string) => state.errors?.[field]?.[0];

  const selected = locations.find((location) => location.id === locationId);

  if (locations.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-2 py-6 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">No active stock locations</p>
          <p>Add or reactivate a stock location in settings before counting stock.</p>
        </CardContent>
      </Card>
    );
  }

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

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="size-4 text-muted-foreground" aria-hidden />
              Count details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField label="Stock location" htmlFor="locationId" required error={error("locationId")}>
              <NativeSelect id="locationId" name="locationId" defaultValue={locationId} required>
                {locations.map((location) => (
                  <option key={location.id} value={location.id} disabled={location.batchCount === 0}>
                    {location.name} · {location.batchCount} active batch
                    {location.batchCount === 1 ? "" : "es"}
                    {location.batchCount === 0 ? " (nothing to count)" : ""}
                  </option>
                ))}
              </NativeSelect>
            </FormField>

            <FormField
              label="Notes"
              htmlFor="notes"
              hint="Who is counting, which aisle, or anything unusual."
              error={error("notes")}
            >
              <Textarea
                id="notes"
                name="notes"
                rows={3}
                maxLength={300}
                defaultValue={notes}
                placeholder="e.g. monthly count, front shelf and dispensary"
              />
            </FormField>

            {selected ? (
              <p className="text-xs text-muted-foreground">
                The sheet will include {selected.batchCount} batch
                {selected.batchCount === 1 ? "" : "es"} currently active at {selected.name}.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="size-4 text-muted-foreground" aria-hidden />
                How counts work
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              <p>Starting a count snapshots every active batch and its expected quantity.</p>
              <p>You can save a draft and come back. No stock changes while the count is a draft.</p>
              <p>Submit the completed sheet when every line has a counted quantity.</p>
              <p>A manager approves the sheet, which posts variance movements and corrects stock.</p>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <SubmitButton className="w-full" size="lg" pendingLabel="Starting count…">
              Start count
            </SubmitButton>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              render={<Link href="/inventory/counts" />}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
