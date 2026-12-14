import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  CalendarDays,
  ClipboardCheck,
  Pencil,
  Pills,
  ReceiptText,
  ShieldAlert,
  ShoppingCart,
  Stethoscope,
  UserRound,
  XCircle,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  formatNumber,
} from "@/lib/format";
import {
  ALLERGY_SEVERITY_LABELS,
  PRESCRIPTION_STATUS_LABELS,
} from "@/lib/validation/prescription";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { PrescriptionDecisionForm } from "../prescription-decision";
import { verifyPrescriptionAction } from "../actions";

type DispensingRow = {
  id: string;
  quantity: unknown;
  dispensedAt: Date;
  dispensedBy: { name: string };
  batch: { batchNumber: string; expiryDate: Date };
  prescriptionItem: { product: { name: string; unit: string } };
};

type SaleRow = {
  id: string;
  number: string;
  soldAt: Date;
  total: unknown;
  status: string;
  cashier: { name: string };
};

type RestrictedRow = {
  id: string;
  productName: string;
  quantity: unknown;
  dispensedAt: Date;
  dispensedByName: string;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const SEVERITY_STYLES: Record<string, string> = {
  MILD: "text-muted-foreground",
  MODERATE: "text-warning",
  SEVERE: "text-destructive",
};

async function PrescriptionDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePagePermission("prescription:read");
  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const updated = first(query.updated) === "1";
  const rejected = first(query.rejected) === "1";
  const cancelled = first(query.cancelled) === "1";

  const prescription = await prisma.prescription.findUnique({
    where: { id },
    include: {
      patient: {
        select: {
          id: true,
          reference: true,
          firstName: true,
          lastName: true,
          phone: true,
          dateOfBirth: true,
          gender: true,
          allergies: { orderBy: { allergen: "asc" } },
        },
      },
      customer: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      verifiedBy: { select: { name: true } },
      items: {
        orderBy: { id: "asc" },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              unit: true,
              prescriptionClass: true,
            },
          },
        },
      },
      dispensing: {
        orderBy: { dispensedAt: "desc" },
        select: {
          id: true,
          quantity: true,
          dispensedAt: true,
          dispensedBy: { select: { name: true } },
          batch: { select: { batchNumber: true, expiryDate: true } },
          prescriptionItem: {
            select: { product: { select: { name: true, unit: true } } },
          },
        },
      },
      sales: {
        orderBy: { soldAt: "desc" },
        select: {
          id: true,
          number: true,
          soldAt: true,
          total: true,
          status: true,
          cashier: { select: { name: true } },
        },
      },
      restrictedEntries: {
        orderBy: { dispensedAt: "desc" },
        select: {
          id: true,
          quantity: true,
          dispensedAt: true,
          dispensedBy: { select: { name: true } },
          product: { select: { name: true } },
        },
      },
    },
  });

  if (!prescription) notFound();

  const canEdit = userCan(user, "prescription:create");
  const canVerify = userCan(user, "prescription:verify");
  const canDispense = userCan(user, "sale:create");

  const isReceived = prescription.status === "RECEIVED";
  const canVerifyNow =
    !prescription.verifiedAt &&
    ["RECEIVED", "PARTIALLY_DISPENSED"].includes(prescription.status);
  const isDispensable = ["RECEIVED", "VERIFIED", "PARTIALLY_DISPENSED"].includes(
    prescription.status,
  );
  const hasDispensing = prescription.dispensing.length > 0;
  const isControlled = prescription.items.some(
    (item) => item.product.prescriptionClass === "CONTROLLED",
  );
  // Controlled medicines can only leave the shelf after a pharmacist verifies
  // the prescription, so do not offer the shortcut before that.
  const canDispenseNow =
    isDispensable &&
    (!isControlled || ["VERIFIED", "PARTIALLY_DISPENSED"].includes(prescription.status));

  const fullName = `${prescription.patient.firstName} ${prescription.patient.lastName}`;
  const totalRemaining = prescription.items.reduce(
    (sum, item) =>
      sum + Math.max(0, Number(item.quantityPrescribed) - Number(item.quantityDispensed)),
    0,
  );
  const totalPrescribed = prescription.items.reduce(
    (sum, item) => sum + Number(item.quantityPrescribed),
    0,
  );

  const dispensingColumns: DataColumn<DispensingRow>[] = [
    {
      key: "medicine",
      header: "Medicine",
      cell: (record) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">
            {record.prescriptionItem.product.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            Batch {record.batch.batchNumber} · expires {formatDate(record.batch.expiryDate)}
          </p>
        </div>
      ),
    },
    {
      key: "quantity",
      header: "Quantity",
      align: "right",
      cell: (record) => (
        <span className="tabular text-sm">
          {formatQuantity(record.quantity)} {record.prescriptionItem.product.unit}
        </span>
      ),
    },
    {
      key: "when",
      header: "Dispensed",
      align: "right",
      hideBelow: "md",
      cell: (record) => (
        <div className="text-right text-sm">
          <p>{formatDateTime(record.dispensedAt)}</p>
          <p className="text-xs text-muted-foreground">{record.dispensedBy.name}</p>
        </div>
      ),
    },
  ];

  const saleColumns: DataColumn<SaleRow>[] = [
    {
      key: "number",
      header: "Sale",
      cell: (sale) => (
        <div className="min-w-0">
          <Link
            href={`/sales/${sale.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {sale.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDateTime(sale.soldAt)} · {sale.cashier.name}
          </span>
        </div>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (sale) => <span className="tabular text-sm">{formatMoney(sale.total)}</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (sale) => <StatusBadge status={sale.status} />,
    },
  ];

  const restrictedColumns: DataColumn<RestrictedRow>[] = [
    {
      key: "medicine",
      header: "Controlled medicine",
      cell: (record) => <span className="text-sm font-medium">{record.productName}</span>,
    },
    {
      key: "quantity",
      header: "Quantity",
      align: "right",
      cell: (record) => <span className="tabular text-sm">{formatQuantity(record.quantity)}</span>,
    },
    {
      key: "when",
      header: "Recorded",
      align: "right",
      hideBelow: "sm",
      cell: (record) => (
        <div className="text-right text-sm">
          <p>{formatDateTime(record.dispensedAt)}</p>
          <p className="text-xs text-muted-foreground">{record.dispensedByName}</p>
        </div>
      ),
    },
  ];

  const restrictedRows: RestrictedRow[] = prescription.restrictedEntries.map((entry) => ({
    id: entry.id,
    productName: entry.product.name,
    quantity: entry.quantity,
    dispensedAt: entry.dispensedAt,
    dispensedByName: entry.dispensedBy.name,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title={prescription.reference}
        description={`${fullName} · ${prescription.patient.reference} · issued ${formatDate(prescription.issuedAt)}`}
        backHref="/prescriptions"
        backLabel="Prescriptions"
        actions={
          <>
            {canDispenseNow && canDispense ? (
              <Button
                size="sm"
                render={<Link href={`/pos?prescription=${prescription.id}`} />}
              >
                <ShoppingCart className="size-4" aria-hidden />
                Dispense at POS
              </Button>
            ) : null}
            {isReceived && canEdit ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/prescriptions/${prescription.id}/edit`} />}
              >
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            ) : null}
            {canVerifyNow && canVerify ? (
              <ConfirmAction
                action={verifyPrescriptionAction}
                fields={{ id: prescription.id }}
                trigger={
                  <>
                    <BadgeCheck className="size-4" aria-hidden />
                    Verify
                  </>
                }
                triggerVariant="default"
                triggerSize="sm"
                title={`Verify ${prescription.reference}?`}
                description="Verifying confirms the prescription is legible, legal and clinically safe. Verification is recorded in the audit trail."
                confirmLabel="Verify prescription"
                destructive={false}
              />
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Prescription captured.</span> Verify it before dispensing
          prescription-only and controlled medicines.
        </div>
      ) : null}

      {updated ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Prescription updated.</span> The changes were written to
          the audit trail.
        </div>
      ) : null}

      {rejected ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <span className="font-medium">Prescription rejected.</span> It can no longer be
          dispensed.
        </div>
      ) : null}

      {cancelled ? (
        <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          <span className="font-medium">Prescription cancelled.</span> It can no longer be
          dispensed.
        </div>
      ) : null}

      {prescription.patient.allergies.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <span className="font-medium">Allergy alert:</span>{" "}
            {prescription.patient.allergies.map((allergy) => allergy.allergen).join(", ")}. Check
            every line against these before dispensing.
          </p>
        </div>
      ) : null}

      {isControlled ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            This prescription contains a controlled medicine. Only a registered pharmacist can
            dispense it, and every dispense is written to the restricted medicine register.
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Status"
          value={PRESCRIPTION_STATUS_LABELS[prescription.status] ?? prescription.status}
          hint={
            prescription.verifiedAt
              ? `Verified ${formatDateTime(prescription.verifiedAt)}`
              : "Not yet verified"
          }
          icon={ClipboardCheck}
          tone={
            prescription.status === "DISPENSED"
              ? "success"
              : prescription.status === "REJECTED" || prescription.status === "CANCELLED"
                ? "danger"
                : prescription.status === "PARTIALLY_DISPENSED"
                  ? "warning"
                  : "info"
          }
        />
        <StatCard
          label="Medicines"
          value={formatNumber(prescription.items.length)}
          hint={`${formatQuantity(totalPrescribed)} units prescribed`}
          icon={Pills}
        />
        <StatCard
          label="Outstanding"
          value={formatQuantity(totalRemaining)}
          hint={totalRemaining > 0 ? "Still to dispense" : "Fully dispensed"}
          icon={Stethoscope}
          tone={totalRemaining > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Sales"
          value={formatNumber(prescription.sales.length)}
          hint={`${formatNumber(prescription.dispensing.length)} dispensing entries`}
          icon={ReceiptText}
          tone="info"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Prescribed medicines</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-border">
                {prescription.items.map((item) => {
                  const prescribed = Number(item.quantityPrescribed);
                  const dispensed = Number(item.quantityDispensed);
                  const remaining = Math.max(0, prescribed - dispensed);
                  const progress = prescribed > 0 ? (dispensed / prescribed) * 100 : 0;

                  return (
                    <li key={item.id} className="space-y-2 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                            {item.product.name}
                            {item.product.prescriptionClass !== "OTC" ? (
                              <StatusBadge status={item.product.prescriptionClass} />
                            ) : null}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {item.product.sku} · {item.dosageInstructions}
                          </p>
                        </div>
                        <div className="text-right text-sm">
                          <p className="tabular font-medium">
                            {formatQuantity(remaining)} {item.product.unit} left
                          </p>
                          <p className="tabular text-xs text-muted-foreground">
                            {formatQuantity(dispensed)} of {formatQuantity(prescribed)}
                          </p>
                        </div>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            progress >= 100 ? "bg-success" : "bg-primary",
                          )}
                          style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                        />
                      </div>

                      <p className="text-xs text-muted-foreground">
                        {item.durationDays ? `${item.durationDays} day course · ` : ""}
                        {item.refillsAllowed > 0
                          ? `${item.refillsAllowed} refill${item.refillsAllowed === 1 ? "" : "s"} allowed`
                          : "No refills"}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Dispensing history</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={dispensingColumns}
                rows={prescription.dispensing}
                getRowKey={(record) => record.id}
                className="rounded-none border-0"
                emptyTitle="Nothing dispensed yet"
                emptyDescription={
                  isDispensable
                    ? "Open the POS with this prescription to dispense the remaining medicines."
                    : "This prescription cannot be dispensed in its current state."
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sales</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={saleColumns}
                rows={prescription.sales}
                getRowKey={(sale) => sale.id}
                className="rounded-none border-0"
                emptyTitle="No sales yet"
                emptyDescription="Completed POS sales for this prescription appear here."
              />
            </CardContent>
          </Card>

          {restrictedRows.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldAlert className="size-4 text-warning" aria-hidden />
                  Restricted medicine register
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <DataTable
                  columns={restrictedColumns}
                  rows={restrictedRows}
                  getRowKey={(record) => record.id}
                  className="rounded-none border-0"
                  emptyTitle="No register entries"
                />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Name</span>
                <Link
                  href={`/patients/${prescription.patient.id}`}
                  className="text-right font-medium text-foreground hover:text-primary"
                >
                  {fullName}
                </Link>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Reference</span>
                <span className="tabular">{prescription.patient.reference}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Phone</span>
                <span>{prescription.patient.phone ?? "Not recorded"}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Date of birth</span>
                <span>{formatDate(prescription.patient.dateOfBirth)}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Customer</span>
                {prescription.customer ? (
                  <Link
                    href={`/customers/${prescription.customer.id}`}
                    className="text-right text-foreground hover:text-primary"
                  >
                    {prescription.customer.name}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Not linked</span>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Prescriber</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Name</span>
                <span className="text-right font-medium">{prescription.prescriberName}</span>
              </div>
              {prescription.prescriberQualification ? (
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">Qualification</span>
                  <span className="text-right">{prescription.prescriberQualification}</span>
                </div>
              ) : null}
              {prescription.prescriberRegistration ? (
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">Registration</span>
                  <span className="tabular text-right">{prescription.prescriberRegistration}</span>
                </div>
              ) : null}
              {prescription.prescriberContact ? (
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">Contact</span>
                  <span className="text-right">{prescription.prescriberContact}</span>
                </div>
              ) : null}
              <div className="flex items-start justify-between gap-3 border-t border-border pt-3">
                <span className="text-muted-foreground">Issued</span>
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="size-3.5 text-muted-foreground" aria-hidden />
                  {formatDate(prescription.issuedAt)}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Captured by</span>
                <span className="flex items-center gap-1.5 text-right">
                  <UserRound className="size-3.5 text-muted-foreground" aria-hidden />
                  {prescription.createdBy.name}
                </span>
              </div>
              {prescription.verifiedBy ? (
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">Verified by</span>
                  <span className="text-right">{prescription.verifiedBy.name}</span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {prescription.patient.allergies.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="size-4 text-destructive" aria-hidden />
                  Recorded allergies
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {prescription.patient.allergies.map((allergy) => (
                  <div key={allergy.id} className="rounded-lg border border-border px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{allergy.allergen}</p>
                      {allergy.severity ? (
                        <span
                          className={cn(
                            "text-xs font-medium",
                            SEVERITY_STYLES[allergy.severity] ?? "text-muted-foreground",
                          )}
                        >
                          {ALLERGY_SEVERITY_LABELS[
                            allergy.severity as keyof typeof ALLERGY_SEVERITY_LABELS
                          ] ?? allergy.severity}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {allergy.reaction ?? "Reaction not recorded"}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {prescription.notes ? (
            <Card>
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-sm text-muted-foreground">
                  {prescription.notes}
                </p>
              </CardContent>
            </Card>
          ) : null}

          {canVerify && (isReceived || prescription.status === "VERIFIED") ? (
            <Card>
              <CardHeader>
                <CardTitle>Review actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {isReceived ? (
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      <Ban className="size-3.5" aria-hidden />
                      Reject
                    </p>
                    <PrescriptionDecisionForm prescriptionId={prescription.id} mode="reject" />
                  </div>
                ) : null}

                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    <XCircle className="size-3.5" aria-hidden />
                    Cancel
                  </p>
                  {hasDispensing ? (
                    <p className="text-xs text-muted-foreground">
                      This prescription has already been dispensed and can no longer be
                      cancelled.
                    </p>
                  ) : (
                    <PrescriptionDecisionForm prescriptionId={prescription.id} mode="cancel" />
                  )}
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Button
            variant="outline"
            className="w-full"
            render={<Link href={`/patients/${prescription.patient.id}`} />}
          >
            <UserRound className="size-4" aria-hidden />
            Open patient record
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function PrescriptionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <PrescriptionDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
