"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, PackagePlus } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput, QuantityInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { ProductPicker, type ProductOption } from "@/components/app/product-picker";
import { SubmitButton } from "@/components/app/submit-button";
import { receiveStockAction } from "../actions";

type LocationOption = { id: string; name: string; isSellable: boolean };

export function ReceiveStockForm({
  products,
  locations,
  initialProductId,
}: {
  products: ProductOption[];
  locations: LocationOption[];
  initialProductId?: string;
}) {
  const [selected, setSelected] = useState<ProductOption | null>(
    products.find((product) => product.id === initialProductId) ?? null,
  );
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => receiveStockAction(formData),
    initialActionState,
  );

  const error = (field: string) => state.errors?.[field]?.[0];

  // Values echoed back by a failed submission, so the form refills itself
  // instead of clearing everything the user typed. The attempt token remounts
  // the form so the new defaults take effect.
  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const value = (key: string, fallback = "") =>
    typeof submitted[key] === "string" ? (submitted[key] as string) : fallback;
  const submittedDate = (key: string) => {
    const raw = value(key);
    if (!raw) return undefined;
    const parsed = new Date(`${raw}T00:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  };

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {!state.ok && state.message ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>What are you receiving?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField label="Product" htmlFor="productId" required error={error("productId")}>
                <ProductPicker
                  name="productId"
                  products={products}
                  defaultValue={value("productId", initialProductId ?? "")}
                  onSelect={setSelected}
                />
              </FormField>

              {selected ? (
                <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{selected.name}</span> · {selected.sku} ·{" "}
                  {selected.unit}. Current default price {formatMoney(selected.sellingPrice)}.
                </div>
              ) : null}

              <FormGrid>
                <FormField label="Batch number" htmlFor="batchNumber" required hint="Take this from the supplier's pack or invoice." error={error("batchNumber")}>
                  <Input id="batchNumber" name="batchNumber" required maxLength={60} defaultValue={value("batchNumber")} aria-invalid={Boolean(error("batchNumber"))} />
                </FormField>
                <FormField label="Stock location" htmlFor="locationId" required error={error("locationId")}>
                  <NativeSelect id="locationId" name="locationId" defaultValue={value("locationId", locations[0]?.id ?? "")}>
                    {locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                        {location.isSellable ? "" : " (not sellable)"}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField label="Expiry date" htmlFor="expiryDate" required error={error("expiryDate")}>
                  <DatePicker name="expiryDate" placeholder="Choose expiry date" defaultValue={submittedDate("expiryDate")} />
                </FormField>
                <FormField label="Manufacturing date" htmlFor="manufacturingDate" error={error("manufacturingDate")}>
                  <DatePicker name="manufacturingDate" placeholder="Optional" defaultValue={submittedDate("manufacturingDate")} clearable />
                </FormField>
              </FormGrid>

              <FormGrid>
                <FormField label="Quantity received" htmlFor="quantity" required error={error("quantity")}>
                  <QuantityInput name="quantity" unit={selected?.unit} placeholder="0" defaultValue={value("quantity")} required />
                </FormField>
                <FormField label="Unit cost" htmlFor="unitCost" required error={error("unitCost")} hint="What you paid the supplier per unit.">
                  <MoneyInput key={`cost-${selected?.id ?? "none"}`} name="unitCost" defaultValue={value("unitCost", selected?.purchasePrice ?? "0.00")} required />
                </FormField>
                <FormField label="Selling price" htmlFor="sellingPrice" required error={error("sellingPrice")} hint="Price charged to patients for this batch.">
                  <MoneyInput key={`price-${selected?.id ?? "none"}`} name="sellingPrice" defaultValue={value("sellingPrice", selected?.sellingPrice ?? "0.00")} required />
                </FormField>
              </FormGrid>

              <FormField label="Notes" htmlFor="notes" error={error("notes")}>
                <Textarea id="notes" name="notes" rows={2} defaultValue={value("notes")} placeholder="Delivery note number, condition of goods, etc." />
              </FormField>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PackagePlus className="size-4 text-muted-foreground" aria-hidden />
                Receiving rules
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              <p>Expired batches are rejected. Stock must arrive with at least one day of shelf life.</p>
              <p>Each batch keeps its own cost and expiry, and is sold first-expiry-first-out.</p>
              <p>Receiving updates the product&apos;s weighted-average purchase price automatically.</p>
              <p>The stock movement and audit entry are permanent.</p>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <SubmitButton className="w-full" size="lg" pendingLabel="Receiving stock…">
              Receive stock
            </SubmitButton>
            <Button variant="outline" size="lg" className="w-full" render={<Link href="/inventory" />}>
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
