import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, PackagePlus, Search, SlidersHorizontal } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type StockRow = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  reorderLevel: string;
  sellingPrice: string;
  stock: string;
  value: string;
  nextExpiry: Date | null;
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const STOCK_EXPRESSION = Prisma.raw(`
  COALESCE(SUM(b."availableQty") FILTER (
    WHERE b.status = 'ACTIVE'
      AND b."expiryDate" > CURRENT_DATE
      AND b."locationId" IN (SELECT id FROM "StockLocation" WHERE "isSellable" = true)
  ), 0)
`);

async function InventoryContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("inventory:read");
  const canReceive = userCan(user, "inventory:receive");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const stockFilter = first(filters.stock) ?? "all";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);
  const offset = (page - 1) * PAGE_SIZE;

  const search = q
    ? Prisma.sql`AND (p.name ILIKE ${`%${q}%`} OR p.sku ILIKE ${`%${q}%`} OR p."genericName" ILIKE ${`%${q}%`})`
    : Prisma.empty;

  const having =
    stockFilter === "out"
      ? Prisma.sql`HAVING ${STOCK_EXPRESSION} <= 0`
      : stockFilter === "low"
        ? Prisma.sql`HAVING ${STOCK_EXPRESSION} > 0 AND ${STOCK_EXPRESSION} <= p."reorderLevel"`
        : Prisma.empty;

  const [rows, countRows, totals] = await Promise.all([
    prisma.$queryRaw<StockRow[]>`
      SELECT p.id, p.name, p.sku, p.unit, p."reorderLevel", p."sellingPrice",
             ${STOCK_EXPRESSION} AS stock,
             COALESCE(SUM(b."availableQty" * b."unitCost") FILTER (
               WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE
             ), 0) AS value,
             MIN(b."expiryDate") FILTER (
               WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE AND b."availableQty" > 0
             ) AS "nextExpiry"
      FROM "Product" p
      LEFT JOIN "StockBatch" b ON b."productId" = p.id
      WHERE p.status = 'ACTIVE'
      ${search}
      GROUP BY p.id
      ${having}
      ORDER BY stock ASC, p.name ASC
      LIMIT ${PAGE_SIZE} OFFSET ${offset}
    `,
    prisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count FROM (
        SELECT p.id
        FROM "Product" p
        LEFT JOIN "StockBatch" b ON b."productId" = p.id
        WHERE p.status = 'ACTIVE'
        ${search}
        GROUP BY p.id
        ${having}
      ) AS filtered
    `,
    prisma.$queryRaw<{ low: number; out: number; value: string }[]>`
      SELECT
        COUNT(*) FILTER (WHERE stock > 0 AND stock <= "reorderLevel")::int AS low,
        COUNT(*) FILTER (WHERE stock <= 0)::int AS out,
        COALESCE(SUM(value), 0)::text AS value
      FROM (
        SELECT p.id, p."reorderLevel",
               ${STOCK_EXPRESSION} AS stock,
               COALESCE(SUM(b."availableQty" * b."unitCost") FILTER (
                 WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE
               ), 0) AS value
        FROM "Product" p
        LEFT JOIN "StockBatch" b ON b."productId" = p.id
        WHERE p.status = 'ACTIVE'
        GROUP BY p.id
      ) AS summary
    `,
  ]);

  const total = countRows[0]?.count ?? 0;
  const summary = totals[0] ?? { low: 0, out: 0, value: "0" };

  const columns: DataColumn<StockRow>[] = [
    {
      key: "product",
      header: "Product",
      cell: (row) => (
        <div className="min-w-0">
          <Link href={`/products/${row.id}`} className="block truncate font-medium text-foreground hover:text-primary">
            {row.name}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">{row.sku}</span>
        </div>
      ),
    },
    {
      key: "stock",
      header: "Sellable stock",
      align: "right",
      cell: (row) => {
        const stock = toNumber(row.stock);
        const low = stock > 0 && stock <= toNumber(row.reorderLevel);
        return (
          <span
            className={cn(
              "tabular inline-flex rounded-md px-1.5 py-0.5 text-sm font-medium",
              stock <= 0 ? "bg-destructive/10 text-destructive" : low ? "bg-warning/15 text-warning" : "text-foreground",
            )}
          >
            {formatQuantity(stock)} {row.unit}
          </span>
        );
      },
    },
    {
      key: "reorder",
      header: "Reorder at",
      align: "right",
      hideBelow: "md",
      cell: (row) => <span className="tabular text-sm text-muted-foreground">{formatQuantity(row.reorderLevel)}</span>,
    },
    {
      key: "value",
      header: "Value at cost",
      align: "right",
      hideBelow: "sm",
      cell: (row) => <span className="tabular text-sm text-muted-foreground">{formatMoney(row.value)}</span>,
    },
    {
      key: "expiry",
      header: "Next expiry",
      align: "right",
      hideBelow: "lg",
      cell: (row) =>
        row.nextExpiry ? (
          <div>
            <span className="block text-sm">{formatDate(row.nextExpiry)}</span>
            <span className="block text-xs text-muted-foreground">FEFO batch</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (row) =>
        toNumber(row.stock) <= 0 ? (
          <StatusBadge status="OUT_OF_STOCK" />
        ) : toNumber(row.stock) <= toNumber(row.reorderLevel) ? (
          <StatusBadge status="LOW" />
        ) : (
          <StatusBadge status="ACTIVE" label="Healthy" />
        ),
    },
  ];

  const hasFilters = Boolean(q || stockFilter !== "all");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock overview"
        description="Sellable stock across all locations, with expiry-aware totals."
        actions={
          canReceive ? (
            <Button size="sm" render={<Link href="/inventory/receive" />}>
              <PackagePlus className="size-4" aria-hidden />
              Receive stock
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card size="sm" className="py-3">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Low stock</p>
              <p className="tabular text-xl font-semibold">{summary.low}</p>
            </div>
            <AlertTriangle className="size-5 text-warning" aria-hidden />
          </CardContent>
        </Card>
        <Card size="sm" className="py-3">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Out of stock</p>
              <p className="tabular text-xl font-semibold">{summary.out}</p>
            </div>
            <AlertTriangle className="size-5 text-destructive" aria-hidden />
          </CardContent>
        </Card>
        <Card size="sm" className="py-3">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Stock value at cost</p>
              <p className="tabular text-xl font-semibold">{formatMoney(summary.value)}</p>
            </div>
            <PackagePlus className="size-5 text-info" aria-hidden />
          </CardContent>
        </Card>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        emptyTitle={hasFilters ? "No stock matches your filters" : "No active products"}
        emptyDescription={hasFilters ? "Try clearing the search or stock filter." : "Add products and receive stock to get started."}
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/inventory" />}>Clear filters</Button>
          ) : canReceive ? (
            <Button size="sm" render={<Link href="/inventory/receive" />}>Receive stock</Button>
          ) : undefined
        }
        toolbar={
          <form method="get" className="w-full">
            <TableToolbar>
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input name="q" defaultValue={q} placeholder="Search product or SKU…" className="h-9 pl-8" aria-label="Search stock" />
              </div>
              <NativeSelect name="stock" defaultValue={stockFilter} className="sm:w-40" aria-label="Filter stock level">
                <option value="all">All stock levels</option>
                <option value="low">Low stock</option>
                <option value="out">Out of stock</option>
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/inventory" />}>Reset</Button>
              ) : null}
            </TableToolbar>
          </form>
        }
        footer={total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/inventory" searchParams={filters} /> : null}
      />
    </div>
  );
}

export default function InventoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <InventoryContent searchParams={searchParams} />
    </Suspense>
  );
}
