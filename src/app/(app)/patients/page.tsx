import { Suspense } from "react";
import Link from "next/link";
import {
  HeartPulse,
  Link2,
  Plus,
  Search,
  SlidersHorizontal,
  UserPlus,
  Users,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatAge, formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { GENDER_LABELS } from "@/lib/validation/prescription";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 20;

type SearchParams = Record<string, string | string[] | undefined>;

type PatientRow = {
  id: string;
  reference: string;
  firstName: string;
  lastName: string;
  gender: keyof typeof GENDER_LABELS;
  dateOfBirth: Date | null;
  phone: string | null;
  nhisNumber: string | null;
  createdAt: Date;
  customer: { name: string } | null;
  _count: { prescriptions: number; sales: number; allergies: number };
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function PatientsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("patient:read");
  const canWrite = userCan(user, "patient:write");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const linked = first(filters.linked) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { firstName: { contains: q, mode: "insensitive" as const } },
            { lastName: { contains: q, mode: "insensitive" as const } },
            { reference: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q } },
            { nhisNumber: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(linked === "linked" ? { customerId: { not: null } } : {}),
    ...(linked === "unlinked" ? { customerId: null } : {}),
  };

  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [patients, total, allPatients, newThisMonth, withAllergies, linkedCount] =
    await Promise.all([
      prisma.patient.findMany({
        where,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          reference: true,
          firstName: true,
          lastName: true,
          gender: true,
          dateOfBirth: true,
          phone: true,
          nhisNumber: true,
          createdAt: true,
          customer: { select: { name: true } },
          _count: { select: { prescriptions: true, sales: true, allergies: true } },
        },
      }),
      prisma.patient.count({ where }),
      prisma.patient.count(),
      prisma.patient.count({ where: { createdAt: { gte: startOfMonth } } }),
      prisma.patient.count({ where: { allergies: { some: {} } } }),
      prisma.patient.count({ where: { customerId: { not: null } } }),
    ]);

  const rows: PatientRow[] = patients;

  const columns: DataColumn<PatientRow>[] = [
    {
      key: "patient",
      header: "Patient",
      cell: (patient) => (
        <div className="min-w-0">
          <Link
            href={`/patients/${patient.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {patient.firstName} {patient.lastName}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {patient.reference} · registered {formatDate(patient.createdAt)}
          </span>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      hideBelow: "md",
      cell: (patient) => (
        <div className="min-w-0 text-sm text-muted-foreground">
          <span className="block truncate">{patient.phone ?? "No phone"}</span>
          {patient.nhisNumber ? (
            <span className="block truncate text-xs">NHIS {patient.nhisNumber}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "age",
      header: "Age / gender",
      hideBelow: "lg",
      cell: (patient) => (
        <span className="text-sm text-muted-foreground">
          {formatAge(patient.dateOfBirth)} · {GENDER_LABELS[patient.gender]}
        </span>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      hideBelow: "xl",
      cell: (patient) =>
        patient.customer ? (
          <span className="block max-w-40 truncate text-sm text-muted-foreground">
            {patient.customer.name}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Not linked</span>
        ),
    },
    {
      key: "prescriptions",
      header: "Rx",
      align: "right",
      hideBelow: "sm",
      cell: (patient) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatNumber(patient._count.prescriptions)}
        </span>
      ),
    },
    {
      key: "allergies",
      header: "Allergies",
      align: "right",
      hideBelow: "lg",
      cell: (patient) => (
        <span
          className={cn(
            "tabular text-sm",
            patient._count.allergies > 0
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {patient._count.allergies > 0 ? formatNumber(patient._count.allergies) : "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (patient) => (
        <Link
          href={`/patients/${patient.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          View
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || linked);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Patients"
        description="Patient records, allergies and prescription history."
        actions={
          canWrite ? (
            <Button size="sm" render={<Link href="/patients/new" />}>
              <Plus className="size-4" aria-hidden />
              New patient
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Patients"
          value={formatNumber(allPatients)}
          hint={`${formatNumber(newThisMonth)} registered this month`}
          icon={Users}
        />
        <StatCard
          label="New this month"
          value={formatNumber(newThisMonth)}
          hint="Since the first of the month"
          icon={UserPlus}
          tone="info"
        />
        <StatCard
          label="Allergy alerts"
          value={formatNumber(withAllergies)}
          hint="Patients with at least one recorded allergy"
          icon={HeartPulse}
          tone={withAllergies > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Linked customers"
          value={formatNumber(linkedCount)}
          hint="Patients with a customer account"
          icon={Link2}
          tone="success"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(patient) => patient.id}
        emptyTitle={hasFilters ? "No patients match your search" : "No patients yet"}
        emptyDescription={
          hasFilters
            ? "Try a different name, reference, phone or NHIS number."
            : canWrite
              ? "Register the first patient to start capturing prescriptions."
              : "A pharmacist or manager can register patients."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/patients" />}>
              Clear filters
            </Button>
          ) : canWrite ? (
            <Button size="sm" render={<Link href="/patients/new" />}>
              <Plus className="size-4" aria-hidden />
              New patient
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
                  placeholder="Search name, reference, phone or NHIS…"
                  className="h-9 pl-8"
                  aria-label="Search patients"
                />
              </div>
              <NativeSelect
                name="linked"
                defaultValue={linked}
                className="sm:w-44"
                aria-label="Filter by customer link"
              >
                <option value="">All patients</option>
                <option value="linked">Linked to a customer</option>
                <option value="unlinked">No customer account</option>
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/patients" />}>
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
              basePath="/patients"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function PatientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
      <PatientsContent searchParams={searchParams} />
    </Suspense>
  );
}
