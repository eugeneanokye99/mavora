import { Suspense } from "react";
import Link from "next/link";
import { ClipboardList, Plus, Search, SlidersHorizontal, ThumbsDown, ThumbsUp } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDateTime, formatNumber } from "@/lib/format";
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

type AdjustmentRow = {
  id: string;
  reference: string;
  reason: string;
  status: string;
  notes: string | null;
  createdAt: Date;
  decidedAt: Date | null;
  requestedBy: { name: string };
  approvedBy: { name: string } | null;
  items: number;
  netDelta: number;
};

const PAGE_SIZE = 20;
const STATUSES = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function AdjustmentsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("inventory:adjust");
  const canApprove = userCan(user, "inventory:adjust:approve");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const requestedStatus = first(filters.status) ?? "";
  const status = STATUSES.includes(requestedStatus as (typeof STATUSES)[number])
    ? requestedStatus
    : "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" as const } },
            { reason: { contains: q, mode: "insensitive" as const } },
            { notes: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(status ? { status: status as (typeof STATUSES)[number] } : {}),
  };

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [adjustments, total, pending, approvedRecent, rejectedRecent, pendingLines] =
    await Promise.all([
      prisma.stockAdjustment.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          reference: true,
          reason: true,
          status: true,
          notes: true,
          createdAt: true,
          decidedAt: true,
          requestedBy: { select: { name: true } },
          approvedBy: { select: { name: true } },
          items: { select: { delta: true } },
        },
      }),
      prisma.stockAdjustment.count({ where }),
      prisma.stockAdjustment.count({ where: { status: "PENDING" } }),
      prisma.stockAdjustment.count({ where: { status: "APPROVED", decidedAt: { gte: since } } }),
      prisma.stockAdjustment.count({ where: { status: "REJECTED", decidedAt: { gte: since } } }),
      prisma.stockAdjustmentItem.count({ where: { adjustment: { status: "PENDING" } } }),
    ]);

  const rows: AdjustmentRow[] = adjustments.map((adjustment) => ({
    id: adjustment.id,
    reference: adjustment.reference,
    reason: adjustment.reason,
    status: adjustment.status,
    notes: adjustment.notes,
    createdAt: adjustment.createdAt,
    decidedAt: adjustment.decidedAt,
    requestedBy: adjustment.requestedBy,
    approvedBy: adjustment.approvedBy,
    items: adjustment.items.length,
    netDelta: adjustment.items.reduce((sum, item) => sum + Number(item.delta), 0),
  }));

  const columns: DataColumn<AdjustmentRow>[] = [
    {
      key: "reference",
      header: "Adjustment",
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/inventory/adjustments/${row.id}`}
            className="block truncate font-mono text-sm font-medium text-foreground hover:text-primary"
          >
            {row.reference}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">{row.reason}</span>
        </div>
      ),
    },
    {
      key: "items",
      header: "Batches",
      align: "right",
      hideBelow: "sm",
      cell: (row) => <span className="tabular text-sm">{formatNumber(row.items)}</span>,
    },
    {
      key: "delta",
      header: "Net change",
      align: "right",
      hideBelow: "md",
      cell: (row) => (
        <span
          className={cn(
            "tabular text-sm",
            row.netDelta < 0
              ? "text-destructive"
              : row.netDelta > 0
                ? "text-success"
                : "text-muted-foreground",
          )}
        >
          {row.netDelta > 0 ? "+" : ""}
          {formatNumber(row.netDelta)}
        </span>
      ),
    },
    {
      key: "requested",
      header: "Requested by",
      hideBelow: "lg",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate text-sm">{row.requestedBy.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDateTime(row.createdAt)}
          </span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (row) => (
        <div className="flex flex-col items-end gap-1">
          <StatusBadge status={row.status} />
          {row.decidedAt ? (
            <span className="text-xs text-muted-foreground">{formatDateTime(row.decidedAt)}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (row) => (
        <Link
          href={`/inventory/adjustments/${row.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          {row.status === "PENDING" && canApprove ? "Review" : "View"}
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || status);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock adjustments"
        description="Damage, expiry, loss and record corrections. Adjustments are applied only after approval."
        backHref="/inventory"
        backLabel="Inventory"
        actions={
          <Button size="sm" render={<Link href="/inventory/adjustments/new" />}>
            <Plus className="size-4" aria-hidden />
            New adjustment
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting approval"
          value={formatNumber(pending)}
          hint={`${formatNumber(pendingLines)} batch line${pendingLines === 1 ? "" : "s"}`}
          icon={ClipboardList}
          tone={pending > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Approved (30 days)"
          value={formatNumber(approvedRecent)}
          hint="Applied to shelf stock"
          icon={ThumbsUp}
          tone="success"
        />
        <StatCard
          label="Rejected (30 days)"
          value={formatNumber(rejectedRecent)}
          hint="No stock was changed"
          icon={ThumbsDown}
          tone={rejectedRecent > 0 ? "info" : "default"}
        />
        <StatCard
          label="Adjustments on record"
          value={formatNumber(total)}
          hint={hasFilters ? "Matching your filters" : "All statuses"}
          icon={ClipboardList}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        emptyTitle={hasFilters ? "No adjustments match your filters" : "No adjustments yet"}
        emptyDescription={
          hasFilters
            ? "Try a different search term or status."
            : "Raise an adjustment for damaged, expired or missing stock. A second person applies it after review."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/inventory/adjustments" />}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" render={<Link href="/inventory/adjustments/new" />}>
              <Plus className="size-4" aria-hidden />
              New adjustment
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
                  placeholder="Search reference, reason or notes…"
                  className="h-9 pl-8"
                  aria-label="Search adjustments"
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
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  render={<Link href="/inventory/adjustments" />}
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
              basePath="/inventory/adjustments"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function AdjustmentsPage({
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
      <AdjustmentsContent searchParams={searchParams} />
    </Suspense>
  );
}
