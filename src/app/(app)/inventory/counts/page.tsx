import { Suspense } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Plus,
  Search,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDate, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

type CountRow = {
  id: string;
  reference: string;
  status: string;
  location: string;
  notes: string | null;
  createdAt: Date;
  submittedAt: Date | null;
  approvedAt: Date | null;
  startedBy: string;
  items: number;
  varianceLines: number;
  netVariance: number;
};

const PAGE_SIZE = 20;
const STATUSES = ["DRAFT", "SUBMITTED", "APPROVED", "CANCELLED"] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function CountsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("inventory:count");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const requestedStatus = first(filters.status) ?? "";
  const status = STATUSES.includes(requestedStatus as (typeof STATUSES)[number])
    ? requestedStatus
    : "";
  const locationId = first(filters.location) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" as const } },
            { notes: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(status ? { status: status as (typeof STATUSES)[number] } : {}),
    ...(locationId ? { locationId } : {}),
  };

  const [counts, total, locations, drafts, submitted, approvedRecent, cancelledRecent] =
    await Promise.all([
      prisma.stockCount.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          reference: true,
          status: true,
          locationId: true,
          notes: true,
          createdAt: true,
          submittedAt: true,
          approvedAt: true,
          startedById: true,
          items: { select: { variance: true } },
        },
      }),
      prisma.stockCount.count({ where }),
      prisma.stockLocation.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
      prisma.stockCount.count({ where: { status: "DRAFT" } }),
      prisma.stockCount.count({ where: { status: "SUBMITTED" } }),
      prisma.stockCount.count({ where: { status: "APPROVED" } }),
      prisma.stockCount.count({ where: { status: "CANCELLED" } }),
    ]);

  const locationNames = new Map(locations.map((location) => [location.id, location.name]));
  const userIds = [...new Set(counts.map((count) => count.startedById))];
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true },
  });
  const userNames = new Map(users.map((user) => [user.id, user.name]));

  const rows: CountRow[] = counts.map((count) => {
    const variances = count.items
      .map((item) => item.variance)
      .filter((value): value is NonNullable<typeof value> => value !== null)
      .map((value) => Number(value));

    return {
      id: count.id,
      reference: count.reference,
      status: count.status,
      location: locationNames.get(count.locationId) ?? "Unknown location",
      notes: count.notes,
      createdAt: count.createdAt,
      submittedAt: count.submittedAt,
      approvedAt: count.approvedAt,
      startedBy: userNames.get(count.startedById) ?? "—",
      items: count.items.length,
      varianceLines: variances.filter((value) => Math.abs(value) >= 0.0005).length,
      netVariance: variances.reduce((sum, value) => sum + value, 0),
    };
  });

  const columns: DataColumn<CountRow>[] = [
    {
      key: "reference",
      header: "Count",
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/inventory/counts/${row.id}`}
            className="block truncate font-mono text-sm font-medium text-foreground hover:text-primary"
          >
            {row.reference}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            Started {formatDate(row.createdAt)} by {row.startedBy}
          </span>
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      hideBelow: "md",
      cell: (row) => <span className="truncate text-sm">{row.location}</span>,
    },
    {
      key: "items",
      header: "Batches",
      align: "right",
      hideBelow: "sm",
      cell: (row) => <span className="tabular text-sm">{formatNumber(row.items)}</span>,
    },
    {
      key: "variances",
      header: "Variances",
      align: "right",
      hideBelow: "lg",
      cell: (row) => (
        <div className="text-right">
          <span className="tabular block text-sm">{formatNumber(row.varianceLines)}</span>
          {row.varianceLines > 0 ? (
            <span
              className={cn(
                "tabular block text-xs",
                row.netVariance < 0 ? "text-destructive" : "text-success",
              )}
            >
              net {row.netVariance > 0 ? "+" : ""}
              {formatNumber(row.netVariance)}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (row) => (
        <Link
          href={`/inventory/counts/${row.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          {row.status === "DRAFT" ? "Count" : "View"}
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || status || locationId);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock counts"
        description="Count shelf stock batch by batch, submit for approval and post variances to the ledger."
        backHref="/inventory"
        backLabel="Inventory"
        actions={
          <Button size="sm" render={<Link href="/inventory/counts/new" />}>
            <Plus className="size-4" aria-hidden />
            New stock count
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Draft counts"
          value={formatNumber(drafts)}
          hint="Still being counted"
          icon={ClipboardList}
          tone={drafts > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Awaiting approval"
          value={formatNumber(submitted)}
          hint="Submitted count sheets"
          icon={ClipboardCheck}
          tone={submitted > 0 ? "info" : "default"}
        />
        <StatCard
          label="Approved"
          value={formatNumber(approvedRecent)}
          hint="Variances posted to stock"
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Cancelled"
          value={formatNumber(cancelledRecent)}
          hint="No stock was changed"
          icon={XCircle}
          tone={cancelledRecent > 0 ? "info" : "default"}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        emptyTitle={hasFilters ? "No counts match your filters" : "No stock counts yet"}
        emptyDescription={
          hasFilters
            ? "Try a different search term, status or location."
            : "Start a count to snapshot the batches held at a location, then enter the quantities you find."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/inventory/counts" />}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" render={<Link href="/inventory/counts/new" />}>
              <Plus className="size-4" aria-hidden />
              New stock count
            </Button>
          )
        }
        toolbar={
          <form method="get" className="w-full">
            <TableToolbar>
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search reference or notes…"
                  className="h-9 pl-8"
                  aria-label="Search stock counts"
                />
              </div>
              <NativeSelect
                name="status"
                defaultValue={status}
                className="sm:w-44"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                {STATUSES.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry.charAt(0) + entry.slice(1).toLowerCase()}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                name="location"
                defaultValue={locationId}
                className="sm:w-52"
                aria-label="Filter by location"
              >
                <option value="">All locations</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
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
                  render={<Link href="/inventory/counts" />}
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
              basePath="/inventory/counts"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function CountsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
      <CountsContent searchParams={searchParams} />
    </Suspense>
  );
}
