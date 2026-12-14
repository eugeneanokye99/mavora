import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  HeartPulse,
  Link2,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  Stethoscope,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatAge, formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ALLERGY_SEVERITY_LABELS,
  GENDER_LABELS,
} from "@/lib/validation/prescription";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AllergyForm } from "../allergy-form";
import { removePatientAllergyAction } from "../actions";

type PrescriptionRow = {
  id: string;
  reference: string;
  status: string;
  issuedAt: Date;
  createdAt: Date;
  prescriberName: string;
  _count: { items: number };
};

type SaleRow = {
  id: string;
  number: string;
  soldAt: Date;
  total: unknown;
  status: string;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const SEVERITY_STYLES: Record<string, string> = {
  MILD: "text-muted-foreground",
  MODERATE: "text-warning",
  SEVERE: "text-destructive",
};

async function PatientDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePagePermission("patient:read");
  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const updated = first(query.updated) === "1";

  const patient = await prisma.patient.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, name: true, phone: true } },
      allergies: { orderBy: { allergen: "asc" } },
      prescriptions: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          reference: true,
          status: true,
          issuedAt: true,
          createdAt: true,
          prescriberName: true,
          _count: { select: { items: true } },
        },
      },
      sales: {
        orderBy: { soldAt: "desc" },
        take: 10,
        select: { id: true, number: true, soldAt: true, total: true, status: true },
      },
      _count: { select: { prescriptions: true, sales: true } },
    },
  });

  if (!patient) notFound();

  const canWrite = userCan(user, "patient:write");
  const canPrescribe = userCan(user, "prescription:create");
  const lastVisit = patient.sales[0]?.soldAt ?? patient.prescriptions[0]?.createdAt ?? null;
  const fullName = `${patient.firstName} ${patient.lastName}`;

  const prescriptionColumns: DataColumn<PrescriptionRow>[] = [
    {
      key: "reference",
      header: "Prescription",
      cell: (prescription) => (
        <div className="min-w-0">
          <Link
            href={`/prescriptions/${prescription.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {prescription.reference}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            Issued {formatDate(prescription.issuedAt)}
          </span>
        </div>
      ),
    },
    {
      key: "prescriber",
      header: "Prescriber",
      hideBelow: "md",
      cell: (prescription) => (
        <span className="block max-w-40 truncate text-sm text-muted-foreground">
          {prescription.prescriberName}
        </span>
      ),
    },
    {
      key: "items",
      header: "Medicines",
      align: "right",
      hideBelow: "sm",
      cell: (prescription) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatNumber(prescription._count.items)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (prescription) => <StatusBadge status={prescription.status} />,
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
            {formatDateTime(sale.soldAt)}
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

  return (
    <div className="space-y-5">
      <PageHeader
        title={fullName}
        description={`${patient.reference} · ${formatAge(patient.dateOfBirth)} · ${GENDER_LABELS[patient.gender]}`}
        backHref="/patients"
        backLabel="Patients"
        actions={
          <>
            {canPrescribe ? (
              <Button
                size="sm"
                render={<Link href={`/prescriptions/new?patient=${patient.id}`} />}
              >
                <Plus className="size-4" aria-hidden />
                New prescription
              </Button>
            ) : null}
            {canWrite ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/patients/${patient.id}/edit`} />}
              >
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Patient registered.</span> You can capture a prescription
          now.
        </div>
      ) : null}

      {updated ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Patient updated.</span> The changes were written to the
          audit trail.
        </div>
      ) : null}

      {patient.allergies.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <span className="font-medium">Allergy alert:</span>{" "}
            {patient.allergies.map((allergy) => allergy.allergen).join(", ")}. Check every
            prescription against these before dispensing.
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Prescriptions"
          value={formatNumber(patient._count.prescriptions)}
          hint={`${formatNumber(patient.prescriptions.length)} most recent shown`}
          icon={Stethoscope}
        />
        <StatCard
          label="Sales"
          value={formatNumber(patient._count.sales)}
          hint="Linked at the counter"
          icon={ReceiptText}
          tone="info"
        />
        <StatCard
          label="Allergies"
          value={formatNumber(patient.allergies.length)}
          hint={patient.allergies.length > 0 ? "Dispensing alert active" : "None recorded"}
          icon={HeartPulse}
          tone={patient.allergies.length > 0 ? "danger" : "success"}
        />
        <StatCard
          label="Last visit"
          value={lastVisit ? formatDate(lastVisit) : "—"}
          hint={lastVisit ? "Most recent prescription or sale" : "No visits recorded"}
          icon={CalendarClock}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Prescription history</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={prescriptionColumns}
                rows={patient.prescriptions}
                getRowKey={(prescription) => prescription.id}
                className="rounded-none border-0"
                emptyTitle="No prescriptions yet"
                emptyDescription={
                  canPrescribe
                    ? "Capture a prescription to start the dispensing history."
                    : "A pharmacist can capture the first prescription."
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
                rows={patient.sales}
                getRowKey={(sale) => sale.id}
                className="rounded-none border-0"
                emptyTitle="No sales recorded"
                emptyDescription="Sales appear here when the patient is linked at the counter."
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Patient information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Reference</span>
                <span className="tabular font-medium">{patient.reference}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Date of birth</span>
                <span>
                  {formatDate(patient.dateOfBirth)}
                  {patient.dateOfBirth ? ` · ${formatAge(patient.dateOfBirth)}` : ""}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Phone</span>
                <span className="flex items-center gap-1.5">
                  {patient.phone ? (
                    <>
                      <Phone className="size-3.5 text-muted-foreground" aria-hidden />
                      {patient.phone}
                    </>
                  ) : (
                    "Not recorded"
                  )}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">NHIS number</span>
                <span className="tabular">{patient.nhisNumber ?? "Not recorded"}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Customer</span>
                {patient.customer ? (
                  <span className="flex items-center gap-1.5 text-right">
                    <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    {patient.customer.name}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Not linked</span>
                )}
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground">Registered</span>
                <span>{formatDate(patient.createdAt)}</span>
              </div>
              {patient.notes ? (
                <div className="space-y-1 border-t border-border pt-3">
                  <span className="text-muted-foreground">Notes</span>
                  <p className="whitespace-pre-line text-sm">{patient.notes}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Allergies</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {patient.allergies.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No allergies recorded. Add known reactions so they warn the dispenser.
                </p>
              ) : (
                <ul className="space-y-2">
                  {patient.allergies.map((allergy) => (
                    <li
                      key={allergy.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-border px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{allergy.allergen}</p>
                        <p className="text-xs text-muted-foreground">
                          {allergy.reaction ?? "Reaction not recorded"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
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
                        {canWrite ? (
                          <ConfirmAction
                            action={removePatientAllergyAction}
                            fields={{ id: allergy.id }}
                            trigger="Remove"
                            triggerVariant="ghost"
                            triggerSize="sm"
                            title={`Remove ${allergy.allergen} allergy?`}
                            description="The allergy will no longer warn dispensers. The removal is recorded in the audit trail."
                            confirmLabel="Remove allergy"
                          />
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {canWrite ? (
                <div className="border-t border-border pt-3">
                  <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Add allergy
                  </p>
                  <AllergyForm patientId={patient.id} />
                </div>
              ) : null}
            </CardContent>
          </Card>

          {canPrescribe ? (
            <Button
              variant="outline"
              className="w-full"
              render={<Link href={`/prescriptions/new?patient=${patient.id}`} />}
            >
              <Stethoscope className="size-4" aria-hidden />
              Capture prescription
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function PatientDetailPage({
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
      <PatientDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
