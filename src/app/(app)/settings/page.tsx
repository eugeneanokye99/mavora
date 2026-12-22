import { Suspense } from "react";
import { Building2, ReceiptText } from "lucide-react";

import { requirePagePermission, userCan } from "@/lib/auth-session";
import { getSettings } from "@/lib/services/admin";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/app/form-field";
import { SubmitButton } from "@/components/app/submit-button";
import { Skeleton } from "@/components/ui/skeleton";
import { updateSettingsAction } from "./actions";

type SearchParams = Record<string, string | string[] | undefined>;
function first(value: string | string[] | undefined) { return Array.isArray(value) ? value[0] : value; }

async function SettingsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("settings:read");
  const canManage = userCan(user, "settings:manage");
  const sp = await searchParams;
  const saved = first(sp.saved) === "1";
  const settings = await getSettings();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Pharmacy details and system defaults used across receipts, reports, and operations."
      />

      {saved ? <div className="rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">Settings saved.</div> : null}

      <form action={updateSettingsAction} className="space-y-4">
        <fieldset disabled={!canManage} className="space-y-4 disabled:opacity-100">
          <Card>
            <CardHeader className="border-b">
              <CardTitle className="text-sm flex items-center gap-2"><Building2 className="size-4 text-primary" />Pharmacy profile</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <FormGrid>
                <FormField label="Pharmacy name" htmlFor="pharmacyName" required>
                  <Input id="pharmacyName" name="pharmacyName" defaultValue={settings.pharmacyName} required />
                </FormField>
                <FormField label="License number" htmlFor="licenseNumber">
                  <Input id="licenseNumber" name="licenseNumber" defaultValue={settings.licenseNumber ?? ""} />
                </FormField>
              </FormGrid>
              <FormGrid>
                <FormField label="Phone" htmlFor="phone">
                  <Input id="phone" name="phone" defaultValue={settings.phone ?? ""} />
                </FormField>
                <FormField label="Email" htmlFor="email">
                  <Input id="email" name="email" type="email" defaultValue={settings.email ?? ""} />
                </FormField>
              </FormGrid>
              <FormField label="Address" htmlFor="address">
                <Textarea id="address" name="address" defaultValue={settings.address ?? ""} rows={2} />
              </FormField>
              <FormGrid>
                <FormField label="City / town" htmlFor="city">
                  <Input id="city" name="city" defaultValue={settings.city ?? ""} />
                </FormField>
                <FormField label="Region" htmlFor="region">
                  <Input id="region" name="region" defaultValue={settings.region ?? ""} />
                </FormField>
              </FormGrid>
              <FormGrid>
                <FormField label="Ghana digital address" htmlFor="digitalAddress">
                  <Input id="digitalAddress" name="digitalAddress" defaultValue={settings.digitalAddress ?? ""} placeholder="e.g. GA-123-4567" />
                </FormField>
                <FormField label="Currency" htmlFor="currency">
                  <Input id="currency" name="currency" defaultValue={settings.currency} />
                </FormField>
              </FormGrid>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="text-sm flex items-center gap-2"><ReceiptText className="size-4 text-primary" />Receipts & defaults</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <FormGrid>
                <FormField label="Tax / VAT rate (%)" htmlFor="taxRatePercent" hint="Used as a default reference; sales currently record the entered totals.">
                  <Input id="taxRatePercent" name="taxRatePercent" type="number" min="0" max="100" step="0.01" defaultValue={String(settings.taxRatePercent)} />
                </FormField>
                <FormField label="Expiry warning (days)" htmlFor="expiryWarningDays">
                  <Input id="expiryWarningDays" name="expiryWarningDays" type="number" min="1" max="3650" step="1" defaultValue={String(settings.expiryWarningDays)} />
                </FormField>
              </FormGrid>
              <FormGrid>
                <FormField label="Timezone" htmlFor="timezone">
                  <Input id="timezone" name="timezone" defaultValue={settings.timezone} />
                </FormField>
                <FormField label="Low-stock extra lead days" htmlFor="lowStockThresholdDays" hint="Optional planning value for stock monitoring.">
                  <Input id="lowStockThresholdDays" name="lowStockThresholdDays" type="number" min="0" max="3650" step="1" defaultValue={String(settings.lowStockThresholdDays)} />
                </FormField>
              </FormGrid>
              <FormField label="Receipt footer" htmlFor="receiptFooter">
                <Textarea id="receiptFooter" name="receiptFooter" defaultValue={settings.receiptFooter ?? ""} rows={2} />
              </FormField>
            </CardContent>
          </Card>
        </fieldset>

        {canManage ? (
          <div className="flex items-center gap-2">
            <SubmitButton pendingLabel="Saving settings…">Save settings</SubmitButton>
            <p className="text-xs text-muted-foreground">Only users with settings manage permission can change these values.</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">You have read-only access to settings.</p>
        )}
      </form>
    </div>
  );
}

export default function SettingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <SettingsContent searchParams={searchParams} />
    </Suspense>
  );
}
