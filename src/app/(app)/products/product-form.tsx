"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid, FormSection } from "@/components/app/form-field";
import { NativeSelect } from "@/components/app/native-select";
import { MoneyInput, QuantityInput } from "@/components/app/money-input";
import { DatePicker } from "@/components/app/date-picker";
import { SubmitButton } from "@/components/app/submit-button";

type Option = { id: string; name: string };

export type ProductFormInitial = {
  id?: string;
  name?: string;
  sku?: string;
  genericName?: string | null;
  brandName?: string | null;
  description?: string | null;
  categoryId?: string | null;
  manufacturerId?: string | null;
  productType?: string;
  prescriptionClass?: string;
  strength?: string | null;
  dosageForm?: string | null;
  route?: string | null;
  unit?: string;
  packSize?: string | null;
  storageCondition?: string;
  reorderLevel?: string | number;
  sellingPrice?: string | number;
  purchasePrice?: string | number;
  registrationNumber?: string | null;
  registrationStatus?: string;
  registrationExpiry?: Date | null;
  barcode?: string | null;
  status?: string;
};

type ProductFormProps = {
  action: (formData: FormData) => Promise<ActionState>;
  categories: Option[];
  manufacturers: Option[];
  initial?: ProductFormInitial;
  submitLabel: string;
  cancelHref: string;
};

export function ProductForm({
  action,
  categories,
  manufacturers,
  initial = {},
  submitLabel,
  cancelHref,
}: ProductFormProps) {
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => action(formData),
    initialActionState,
  );

  const error = (field: string) => state.errors?.[field]?.[0];

  // A failed submission echoes the entered values back so the form refills
  // instead of clearing everything the user typed. The attempt token remounts
  // the form so the new defaults take effect.
  const submitted = state.data ?? {};
  const attempt = typeof submitted.__attempt === "string" ? submitted.__attempt : "initial";
  const pick = (key: keyof ProductFormInitial): string | undefined => {
    const echoed = submitted[key as string];
    if (typeof echoed === "string") return echoed;

    const base = initial[key];
    if (base === null || base === undefined) return undefined;
    return base instanceof Date ? base.toISOString().slice(0, 10) : String(base);
  };

  const values = {
    id: initial.id,
    name: pick("name"),
    sku: pick("sku"),
    genericName: pick("genericName"),
    brandName: pick("brandName"),
    description: pick("description"),
    categoryId: pick("categoryId"),
    manufacturerId: pick("manufacturerId"),
    productType: pick("productType"),
    prescriptionClass: pick("prescriptionClass"),
    strength: pick("strength"),
    dosageForm: pick("dosageForm"),
    route: pick("route"),
    unit: pick("unit"),
    packSize: pick("packSize"),
    storageCondition: pick("storageCondition"),
    reorderLevel: pick("reorderLevel"),
    sellingPrice: pick("sellingPrice"),
    purchasePrice: pick("purchasePrice"),
    registrationNumber: pick("registrationNumber"),
    registrationStatus: pick("registrationStatus"),
    registrationExpiry: pick("registrationExpiry"),
    barcode: pick("barcode"),
    status: pick("status"),
  };

  const registrationExpiryDate = values.registrationExpiry
    ? new Date(`${values.registrationExpiry.slice(0, 10)}T00:00:00.000Z`)
    : undefined;

  return (
    <form key={attempt} action={formAction} className="space-y-4">
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}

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
              <CardTitle>Product identity</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormGrid>
                <FormField label="Product name" htmlFor="name" required error={error("name")} className="sm:col-span-2">
                  <Input id="name" name="name" defaultValue={values.name} required maxLength={160} aria-invalid={Boolean(error("name"))} />
                </FormField>
                <FormField label="SKU" htmlFor="sku" required hint="Unique stock-keeping code." error={error("sku")}>
                  <Input id="sku" name="sku" defaultValue={values.sku} required className="uppercase" aria-invalid={Boolean(error("sku"))} />
                </FormField>
                <FormField label="Barcode" htmlFor="barcode" hint="Optional, 8–14 digits." error={error("barcode")}>
                  <Input id="barcode" name="barcode" inputMode="numeric" defaultValue={values.barcode ?? ""} aria-invalid={Boolean(error("barcode"))} />
                </FormField>
                <FormField label="Generic name" htmlFor="genericName" error={error("genericName")}>
                  <Input id="genericName" name="genericName" defaultValue={values.genericName ?? ""} />
                </FormField>
                <FormField label="Brand name" htmlFor="brandName" error={error("brandName")}>
                  <Input id="brandName" name="brandName" defaultValue={values.brandName ?? ""} />
                </FormField>
                <FormField label="Category" htmlFor="categoryId" error={error("categoryId")}>
                  <NativeSelect id="categoryId" name="categoryId" defaultValue={values.categoryId ?? ""}>
                    <option value="">Uncategorised</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>{category.name}</option>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField label="Manufacturer" htmlFor="manufacturerId" error={error("manufacturerId")}>
                  <NativeSelect id="manufacturerId" name="manufacturerId" defaultValue={values.manufacturerId ?? ""}>
                    <option value="">Not recorded</option>
                    {manufacturers.map((manufacturer) => (
                      <option key={manufacturer.id} value={manufacturer.id}>{manufacturer.name}</option>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField label="Description" htmlFor="description" error={error("description")} className="sm:col-span-2">
                  <Textarea id="description" name="description" rows={3} defaultValue={values.description ?? ""} />
                </FormField>
              </FormGrid>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Classification & packaging</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormGrid>
                <FormField label="Product type" htmlFor="productType" required error={error("productType")}>
                  <NativeSelect id="productType" name="productType" defaultValue={values.productType ?? "MEDICINE"}>
                    <option value="MEDICINE">Medicine</option>
                    <option value="NON_MEDICINE">Non-medicine</option>
                  </NativeSelect>
                </FormField>
                <FormField label="Prescription class" htmlFor="prescriptionClass" required error={error("prescriptionClass")}>
                  <NativeSelect id="prescriptionClass" name="prescriptionClass" defaultValue={values.prescriptionClass ?? "OTC"}>
                    <option value="OTC">OTC — general sale</option>
                    <option value="PHARMACY_ONLY">Pharmacy only</option>
                    <option value="PRESCRIPTION_ONLY">Prescription only</option>
                    <option value="CONTROLLED">Controlled medicine</option>
                  </NativeSelect>
                </FormField>
                <FormField label="Strength" htmlFor="strength" error={error("strength")}>
                  <Input id="strength" name="strength" defaultValue={values.strength ?? ""} placeholder="e.g. 500mg" />
                </FormField>
                <FormField label="Dosage form" htmlFor="dosageForm" error={error("dosageForm")}>
                  <NativeSelect id="dosageForm" name="dosageForm" defaultValue={values.dosageForm ?? ""}>
                    <option value="">Not applicable</option>
                    {["TABLET","CAPSULE","SYRUP","SUSPENSION","INJECTION","CREAM","OINTMENT","DROPS","SUPPOSITORY","INHALER","POWDER","DEVICE","OTHER"].map((value) => (
                      <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField label="Route" htmlFor="route" error={error("route")}>
                  <NativeSelect id="route" name="route" defaultValue={values.route ?? ""}>
                    <option value="">Not applicable</option>
                    {["ORAL","TOPICAL","INTRAVENOUS","INTRAMUSCULAR","SUBCUTANEOUS","RECTAL","INHALATION","OPHTHALMIC","OTIC","NASAL","VAGINAL","OTHER"].map((value) => (
                      <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField label="Storage condition" htmlFor="storageCondition" error={error("storageCondition")}>
                  <NativeSelect id="storageCondition" name="storageCondition" defaultValue={values.storageCondition ?? "AMBIENT"}>
                    <option value="AMBIENT">Ambient</option>
                    <option value="COOL_DRY">Cool and dry</option>
                    <option value="REFRIGERATED">Refrigerated (2–8°C)</option>
                    <option value="CONTROLLED">Controlled drugs cabinet</option>
                  </NativeSelect>
                </FormField>
                <FormField label="Selling unit" htmlFor="unit" required hint="What one unit means when selling." error={error("unit")}>
                  <Input id="unit" name="unit" defaultValue={values.unit ?? "unit"} required />
                </FormField>
                <FormField label="Pack size" htmlFor="packSize" error={error("packSize")}>
                  <Input id="packSize" name="packSize" defaultValue={values.packSize ?? ""} placeholder="e.g. 100 tablets" />
                </FormField>
              </FormGrid>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pricing & reorder</CardTitle>
            </CardHeader>
            <CardContent>
              <FormGrid>
                <FormField label="Selling price" htmlFor="sellingPrice" required error={error("sellingPrice")}>
                  <MoneyInput name="sellingPrice" defaultValue={values.sellingPrice ?? "0.00"} required />
                </FormField>
                <FormField label="Default purchase price" htmlFor="purchasePrice" error={error("purchasePrice")}>
                  <MoneyInput name="purchasePrice" defaultValue={values.purchasePrice ?? "0.00"} />
                </FormField>
                <FormField label="Reorder level" htmlFor="reorderLevel" hint="Alerts when sellable stock falls to this level." error={error("reorderLevel")}>
                  <QuantityInput name="reorderLevel" defaultValue={values.reorderLevel ?? "10"} />
                </FormField>
              </FormGrid>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Regulatory</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField label="FDA Ghana registration no." htmlFor="registrationNumber" error={error("registrationNumber")}>
                <Input id="registrationNumber" name="registrationNumber" defaultValue={values.registrationNumber ?? ""} />
              </FormField>
              <FormField label="Registration status" htmlFor="registrationStatus" error={error("registrationStatus")}>
                <NativeSelect id="registrationStatus" name="registrationStatus" defaultValue={values.registrationStatus ?? "UNREGISTERED"}>
                  <option value="REGISTERED">Registered</option>
                  <option value="PENDING">Pending</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="UNREGISTERED">Unregistered</option>
                </NativeSelect>
              </FormField>
              <FormField label="Registration expiry" htmlFor="registrationExpiry" error={error("registrationExpiry")}>
                <DatePicker
                  name="registrationExpiry"
                  defaultValue={registrationExpiryDate}
                  placeholder="No expiry recorded"
                  clearable
                />
              </FormField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Availability</CardTitle>
            </CardHeader>
            <CardContent>
              <FormField label="Status" htmlFor="status" error={error("status")}>
                <NativeSelect id="status" name="status" defaultValue={values.status ?? "ACTIVE"}>
                  <option value="ACTIVE">Active — can be sold</option>
                  <option value="INACTIVE">Inactive — hidden from POS</option>
                  <option value="DISCONTINUED">Discontinued</option>
                </NativeSelect>
              </FormField>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <SubmitButton className="w-full" size="lg" pendingLabel="Saving product…">
              {submitLabel}
            </SubmitButton>
            <Button variant="outline" size="lg" className="w-full" render={<Link href={cancelHref} />}>
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
