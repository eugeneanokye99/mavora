import { Suspense } from "react";
import Link from "next/link";
import {
  ClipboardCheck,
  ClipboardList,
  Clock,
  Plus,
  Search,
  SlidersHorizontal,
  Stethoscope,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatNumber } from "@/lib/format";
import { PRESCRIPTION_STATUS_LABELS } from "@/lib/validation/prescription";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

type SearchParams = Record<string, string | string[] | undefined>;

type PrescriptionRow = {
  id: string;
  reference: string;
  status: string;
  issuedAt: Date;
  createdAt: Date;
  patient: { firstName: string; lastName: string; reference: string };
  prescriberName: string;
  _count: { items: number };
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function PrescriptionsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("prescription:read");
  const canCreate = userCan(user, "prescription:create");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const status = first(filters.status) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" as const } },
            { patient: { firstName: { contains: q, mode: "insensitive" as const } } },
            { patient: { lastName: { contains: q, mode: "insensitive" as const } } },
            { prescriberName: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(status ? { status: status as "RECEIVED" | "VERIFIED" | "PARTIALLY_DISPENSED" | "DISPENSED" | "REJECTED" | "CANCELLED" | "EXPIRED" } : {}),
  };

  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [prescriptions, total, received, verified, partial, dispensedThisMonth] = await Promise.all([
    prisma.prescription.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        reference: true,
        status: true,
        issuedAt: true,
        createdAt: true,
        prescriberName: true,
        patient: { select: { firstName: true, lastName: true, reference: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.prescription.count({ where }),
    prisma.prescription.count({ where: { status: "RECEIVED" } }),
    prisma.prescription.count({ where: { status: "VERIFIED" } }),
    prisma.prescription.count({ where: { status: "PARTIALLY_DISPENSED" } }),
    prisma.prescription.count({
      where: { status: "DISPENSED", updatedAt: { gte: startOfMonth } },
    }),
  ]);

  const rows: PrescriptionRow[] = prescriptions;

  const columns: DataColumn<PrescriptionRow>[] = [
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
      key: "patient",
      header: "Patient",
      cell: (prescription) => (
        <div className="min-w-0">
          <span className="block truncate text-sm">
            {prescription.patient.firstName} {prescription.patient.lastName}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {prescription.patient.reference}
          </span>
        </div>
      ),
    },
    {
      key: "prescriber",
      header: "Prescriber",
      hideBelow: "lg",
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
      cell: (prescription) => (
        <StatusBadge
          status={prescription.status}
          label={PRESCRIPTION_STATUS_LABELS[prescription.status]}
        />
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (prescription) => (
        <Link
          href={`/prescriptions/${prescription.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          View
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || status);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Prescriptions"
        description="Capture prescriptions, verify them and dispense at the counter."
        actions={
          canCreate ? (
            <Button size="sm" render={<Link href="/prescriptions/new" />}>
              <Plus className="size-4" aria-hidden />
              New prescription
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting verification"
          value={formatNumber(received)}
          hint="Received but not yet checked by a pharmacist"
          icon={Clock}
          tone={received > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Ready to dispense"
          value={formatNumber(verified)}
          hint="Verified and waiting for the counter"
          icon={ClipboardCheck}
          tone="info"
        />
        <StatCard
          label="Partial fills"
          value={formatNumber(partial)}
          hint="Some medicines still outstanding"
          icon={ClipboardList}
          tone={partial > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Dispensed this month"
          value={formatNumber(dispensedThisMonth)}
          hint="Completed since the first of the month"
          icon={Stethoscope}
          tone="success"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(prescription) => prescription.id}
        emptyTitle={hasFilters ? "No prescriptions match your filters" : "No prescriptions yet"}
        emptyDescription={
          hasFilters
            ? "Try a different reference, patient, prescriber or status."
            : canCreate
              ? "Capture the first prescription to start the dispensing workflow."
              : "A pharmacist or manager can capture prescriptions."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/prescriptions" />}>
              Clear filters
            </Button>
          ) : canCreate ? (
            <Button size="sm" render={<Link href="/prescriptions/new" />}>
              <Plus className="size-4" aria-hidden />
              New prescription
            </Button>
          ) : undefined
        }
        toolbar={
          <form method="get" className="w-full">
            <TableToolbar>
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search reference, patient or prescriber…"
                  className="h-9 pl-8"
                  aria-label="Search prescriptions"
                />
              </div>
              <NativeSelect
                name="status"
                defaultValue={status}
                className="sm:w-48"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                {Object.entries(PRESCRIPTION_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  render={<Link href="/prescriptions" />}
                >
                  Reset
                </Button>
              ) : null}
            </TableToolbar>
          </form>
        }
        footer={
          total > 0 ? (
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              basePath="/prescriptions"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function PrescriptionsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <PrescriptionsContent searchParams={searchParams} />
    </Suspense>
  );
}
