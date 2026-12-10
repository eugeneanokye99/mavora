import { Suspense } from "react";
import Link from "next/link";
import { CalendarClock, Search, SlidersHorizontal } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { daysUntil, formatDate, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type BatchRow = {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  availableQty: unknown;
  unitCost: unknown;
  status: string;
  product: { id: string; name: string; sku: string; unit: string };
  location: { name: string };
};

const PAGE_SIZE = 30;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function BatchesContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("inventory:read");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const status = first(filters.status) ?? "";
  const expiry = first(filters.expiry) ?? "";
  const view = first(filters.view) ?? "stock";
  const locationId = first(filters.location) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const in30 = new Date(today);
  in30.setUTCDate(in30.getUTCDate() + 30);
  const in90 = new Date(today);
  in90.setUTCDate(in90.getUTCDate() + 90);

  const where = {
    ...(q
      ? {
          OR: [
            { batchNumber: { contains: q, mode: "insensitive" as const } },
            { product: { name: { contains: q, mode: "insensitive" as const } } },
            { product: { sku: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(status ? { status: status as "ACTIVE" | "QUARANTINED" | "EXPIRED" | "DEPLETED" | "RETURNED" | "DAMAGED" } : {}),
    ...(locationId ? { locationId } : {}),
    ...(view === "stock" ? { availableQty: { gt: 0 } } : {}),
    ...(view === "empty" ? { availableQty: { lte: 0 } } : {}),
    ...(expiry === "expired"
      ? { expiryDate: { lte: today } }
      : expiry === "30"
        ? { expiryDate: { gt: today, lte: in30 } }
        : expiry === "90"
          ? { expiryDate: { gt: today, lte: in90 } }
          : expiry === "quarantined"
            ? { status: "QUARANTINED" as const }
            : {}),
  };

  const [batches, total, locations] = await Promise.all([
    prisma.stockBatch.findMany({
      where,
      orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        batchNumber: true,
        expiryDate: true,
        availableQty: true,
        unitCost: true,
        status: true,
        product: { select: { id: true, name: true, sku: true, unit: true } },
        location: { select: { name: true } },
      },
    }),
    prisma.stockBatch.count({ where }),
    prisma.stockLocation.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const columns: DataColumn<BatchRow>[] = [
    {
      key: "product",
      header: "Product",
      cell: (batch) => (
        <div className="min-w-0">
          <Link href={`/products/${batch.product.id}`} className="block truncate font-medium text-foreground hover:text-primary">
            {batch.product.name}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {batch.product.sku} · {batch.location.name}
          </span>
        </div>
      ),
    },
    {
      key: "batch",
      header: "Batch",
      hideBelow: "sm",
      cell: (batch) => <span className="font-mono text-xs text-muted-foreground">{batch.batchNumber}</span>,
    },
    {
      key: "expiry",
      header: "Expiry",
      cell: (batch) => {
        const days = daysUntil(batch.expiryDate);
        return (
          <div>
            <span
              className={cn(
                "block text-sm",
                days <= 0 ? "font-medium text-destructive" : days <= 90 ? "font-medium text-warning" : "text-foreground",
              )}
            >
              {formatDate(batch.expiryDate)}
            </span>
            <span className="block text-[0.7rem] text-muted-foreground">
              {days <= 0 ? `${Math.abs(days)} days overdue` : `${days} days left`}
            </span>
          </div>
        );
      },
    },
    {
      key: "available",
      header: "Available",
      align: "right",
      cell: (batch) => (
        <span className="tabular text-sm">
          {formatQuantity(batch.availableQty)} {batch.product.unit}
        </span>
      ),
    },
    {
      key: "cost",
      header: "Unit cost",
      align: "right",
      hideBelow: "lg",
      cell: (batch) => <span className="tabular text-sm text-muted-foreground">{formatMoney(batch.unitCost)}</span>,
    },
    {
      key: "value",
      header: "Value",
      align: "right",
      hideBelow: "md",
      cell: (batch) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatMoney(toNumber(batch.availableQty) * toNumber(batch.unitCost))}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (batch) => <StatusBadge status={batch.status} />,
    },
  ];

  const hasFilters = Boolean(q || status || expiry || locationId || view !== "stock");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Batches"
        description="Every batch with its expiry, cost and sellable balance. Sorted first-expiry-first-out."
        backHref="/inventory"
        backLabel="Inventory"
        actions={
          <Button variant="outline" size="sm" render={<Link href="/inventory/receive" />}>
            Receive stock
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={batches as BatchRow[]}
        getRowKey={(batch) => batch.id}
        emptyTitle={hasFilters ? "No batches match your filters" : "No batches recorded"}
        emptyDescription={hasFilters ? "Adjust the expiry, status or search filters." : "Received stock will appear here."}
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/inventory/batches" />}>Clear filters</Button>
          ) : (
            <Button size="sm" render={<Link href="/inventory/receive" />}>Receive stock</Button>
          )
        }
        toolbar={
          <form method="get" className="w-full">
            <TableToolbar>
              <div className="relative min-w-0 flex-1 sm:max-w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input name="q" defaultValue={q} placeholder="Batch, product or SKU…" className="h-9 pl-8" aria-label="Search batches" />
              </div>
              <NativeSelect name="view" defaultValue={view} className="sm:w-36" aria-label="Stock view">
                <option value="stock">With stock</option>
                <option value="all">All batches</option>
                <option value="empty">Depleted</option>
              </NativeSelect>
              <NativeSelect name="expiry" defaultValue={expiry} className="sm:w-40" aria-label="Expiry filter">
                <option value="">Any expiry</option>
                <option value="30">Expiring in 30 days</option>
                <option value="90">Expiring in 90 days</option>
                <option value="expired">Already expired</option>
                <option value="quarantined">Quarantined</option>
              </NativeSelect>
              <NativeSelect name="status" defaultValue={status} className="sm:w-36" aria-label="Batch status">
                <option value="">Any status</option>
                <option value="ACTIVE">Active</option>
                <option value="QUARANTINED">Quarantined</option>
                <option value="EXPIRED">Expired</option>
                <option value="DAMAGED">Damaged</option>
                <option value="DEPLETED">Depleted</option>
              </NativeSelect>
              <NativeSelect name="location" defaultValue={locationId} className="sm:w-36" aria-label="Location">
                <option value="">All locations</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>{location.name}</option>
                ))}
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/inventory/batches" />}>Reset</Button>
              ) : null}
            </TableToolbar>
          </form>
        }
        footer={total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/inventory/batches" searchParams={filters} /> : null}
      />
    </div>
  );
}

export default function BatchesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-40" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <BatchesContent searchParams={searchParams} />
    </Suspense>
  );
}
