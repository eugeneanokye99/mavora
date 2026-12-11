import { Suspense } from "react";
import Link from "next/link";
import { Banknote, ReceiptText, Search, SlidersHorizontal, TrendingUp } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { Prisma, type SaleStatus } from "@/generated/prisma/client";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatMoney, toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type SaleRow = {
  id: string;
  number: string;
  soldAt: Date;
  total: unknown;
  balanceDue: unknown;
  status: SaleStatus;
  customer: { name: string } | null;
  cashier: { name: string };
  _count: { items: number };
};

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  "COMPLETED",
  "PARTIALLY_PAID",
  "CREDIT",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "VOIDED",
] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

async function SalesContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("sale:read");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const statusFilter = first(filters.status) ?? "all";
  const rangeFilter = first(filters.range) ?? "30d";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);
  const offset = (page - 1) * PAGE_SIZE;

  const where: Prisma.SaleWhereInput = {};

  if (q) {
    where.OR = [
      { number: { contains: q, mode: "insensitive" } },
      { customer: { is: { name: { contains: q, mode: "insensitive" } } } },
    ];
  }

  if (statusFilter !== "all" && (STATUS_OPTIONS as readonly string[]).includes(statusFilter)) {
    where.status = statusFilter as SaleStatus;
  }

  if (rangeFilter !== "all") {
    const start = new Date();
    if (rangeFilter === "today") {
      start.setHours(0, 0, 0, 0);
    } else if (rangeFilter === "7d") {
      start.setDate(start.getDate() - 7);
    } else {
      start.setDate(start.getDate() - 30);
    }
    where.soldAt = { gte: start };
  }

  const today = startOfToday();

  const [rows, total, todayTotals, creditTotals] = await Promise.all([
    prisma.sale.findMany({
      where,
      orderBy: { soldAt: "desc" },
      skip: offset,
      take: PAGE_SIZE,
      select: {
        id: true,
        number: true,
        soldAt: true,
        total: true,
        balanceDue: true,
        status: true,
        customer: { select: { name: true } },
        cashier: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.sale.count({ where }),
    prisma.sale.aggregate({
      where: { soldAt: { gte: today }, status: { not: "VOIDED" } },
      _sum: { total: true },
      _count: true,
    }),
    prisma.sale.aggregate({
      where: { balanceDue: { gt: 0 } },
      _sum: { balanceDue: true },
    }),
  ]);

  const todayRevenue = toNumber(todayTotals._sum.total);
  const todayCount = todayTotals._count;
  const averageBasket = todayCount > 0 ? todayRevenue / todayCount : 0;

  const columns: DataColumn<SaleRow>[] = [
    {
      key: "number",
      header: "Sale",
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/sales/${row.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {row.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDateTime(row.soldAt)}
          </span>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      hideBelow: "sm",
      cell: (row) => (
        <span className="block max-w-48 truncate text-sm">
          {row.customer?.name ?? "Walk-in"}
        </span>
      ),
    },
    {
      key: "cashier",
      header: "Cashier",
      hideBelow: "lg",
      cell: (row) => (
        <span className="block max-w-40 truncate text-sm text-muted-foreground">
          {row.cashier.name}
        </span>
      ),
    },
    {
      key: "items",
      header: "Items",
      align: "right",
      hideBelow: "lg",
      cell: (row) => (
        <span className="tabular text-sm text-muted-foreground">{row._count.items}</span>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (row) => (
        <div>
          <span className="tabular block text-sm font-medium">{formatMoney(row.total)}</span>
          {toNumber(row.balanceDue) > 0 ? (
            <span className="tabular block text-xs text-warning">
              {formatMoney(row.balanceDue)} due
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
  ];

  const hasFilters = Boolean(q) || statusFilter !== "all" || rangeFilter !== "30d";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales"
        description="Every completed transaction, with payments and credit balances."
        actions={
          <Button size="sm" render={<Link href="/pos" />}>
            <ReceiptText className="size-4" aria-hidden />
            New sale
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Revenue today"
          value={formatMoney(todayRevenue)}
          hint={`${todayCount} sale${todayCount === 1 ? "" : "s"} so far`}
          icon={Banknote}
          tone="success"
        />
        <StatCard
          label="Average basket"
          value={formatMoney(averageBasket)}
          hint="Today's average sale value"
          icon={TrendingUp}
          tone="info"
        />
        <StatCard
          label="Outstanding credit"
          value={formatMoney(creditTotals._sum.balanceDue)}
          hint="Balances still owed on credit sales"
          icon={ReceiptText}
          tone="warning"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        emptyTitle={hasFilters ? "No sales match your filters" : "No sales yet"}
        emptyDescription={
          hasFilters
            ? "Try a different search, status or date range."
            : "Complete a sale at the point of sale to see it here."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/sales" />}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" render={<Link href="/pos" />}>
              Open point of sale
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
                  placeholder="Search sale number or customer…"
                  className="h-9 pl-8"
                  aria-label="Search sales"
                />
              </div>
              <NativeSelect
                name="status"
                defaultValue={statusFilter}
                className="sm:w-40"
                aria-label="Filter sale status"
              >
                <option value="all">All statuses</option>
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status.toLowerCase().replaceAll("_", " ")}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                name="range"
                defaultValue={rangeFilter}
                className="sm:w-36"
                aria-label="Filter date range"
              >
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="all">All time</option>
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/sales" />}>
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
              basePath="/sales"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function SalesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <SalesContent searchParams={searchParams} />
    </Suspense>
  );
}
