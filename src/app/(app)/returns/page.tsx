import { Suspense } from "react";
import Link from "next/link";
import {
  ClipboardList,
  PackageX,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Undo2,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatMoney, formatNumber, formatQuantity, toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type ReturnRow = {
  id: string;
  number: string;
  reason: string;
  refundAmount: string;
  refundMethod: string | null;
  createdAt: Date;
  sale: { id: string; number: string; customer: { name: string } | null };
  processedBy: { name: string };
  lines: number;
  quarantined: number;
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfMonth() {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date;
}

async function ReturnsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("sale:refund");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = q
    ? {
        OR: [
          { number: { contains: q, mode: "insensitive" as const } },
          { reason: { contains: q, mode: "insensitive" as const } },
          { sale: { number: { contains: q, mode: "insensitive" as const } } },
          { sale: { customer: { name: { contains: q, mode: "insensitive" as const } } } },
        ],
      }
    : {};

  const monthStart = startOfMonth();

  const [returns, total, todayCount, refundedMonth, quarantined, disposed] = await Promise.all([
    prisma.salesReturn.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        number: true,
        reason: true,
        refundAmount: true,
        refundMethod: true,
        createdAt: true,
        sale: {
          select: {
            id: true,
            number: true,
            customer: { select: { name: true } },
          },
        },
        processedBy: { select: { name: true } },
        items: { select: { quantity: true, disposition: true } },
      },
    }),
    prisma.salesReturn.count({ where }),
    prisma.salesReturn.count({ where: { createdAt: { gte: startOfToday() } } }),
    prisma.salesReturn.aggregate({
      where: { createdAt: { gte: monthStart } },
      _sum: { refundAmount: true },
    }),
    prisma.salesReturnItem.aggregate({
      where: { disposition: "QUARANTINE", return: { createdAt: { gte: monthStart } } },
      _sum: { quantity: true },
    }),
    prisma.salesReturnItem.aggregate({
      where: { disposition: "DISPOSE", return: { createdAt: { gte: monthStart } } },
      _sum: { quantity: true },
    }),
  ]);

  const rows: ReturnRow[] = returns.map((entry) => ({
    id: entry.id,
    number: entry.number,
    reason: entry.reason,
    refundAmount: entry.refundAmount.toString(),
    refundMethod: entry.refundMethod,
    createdAt: entry.createdAt,
    sale: entry.sale,
    processedBy: entry.processedBy,
    lines: entry.items.length,
    quarantined: entry.items
      .filter((item) => item.disposition === "QUARANTINE")
      .reduce((sum, item) => sum + toNumber(item.quantity), 0),
  }));

  const columns: DataColumn<ReturnRow>[] = [
    {
      key: "return",
      header: "Return",
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/returns/${row.id}`}
            className="block truncate font-mono text-sm font-medium text-foreground hover:text-primary"
          >
            {row.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">{row.reason}</span>
        </div>
      ),
    },
    {
      key: "sale",
      header: "Original sale",
      hideBelow: "sm",
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/sales/${row.sale.id}`}
            className="block truncate font-mono text-xs text-foreground hover:text-primary"
          >
            {row.sale.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {row.sale.customer?.name ?? "Walk-in customer"}
          </span>
        </div>
      ),
    },
    {
      key: "refund",
      header: "Refund",
      align: "right",
      cell: (row) => (
        <span className="tabular text-sm font-medium">{formatMoney(row.refundAmount)}</span>
      ),
    },
    {
      key: "method",
      header: "Refunded via",
      align: "right",
      hideBelow: "md",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.refundMethod
            ? row.refundMethod.toLowerCase().replaceAll("_", " ")
            : "Account credit only"}
        </span>
      ),
    },
    {
      key: "quarantine",
      header: "Quarantined",
      align: "right",
      hideBelow: "lg",
      cell: (row) =>
        row.quarantined > 0 ? (
          <span className="tabular text-xs text-warning">{formatQuantity(row.quarantined)}</span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "processed",
      header: "Processed",
      hideBelow: "lg",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate text-sm">{row.processedBy.name}</span>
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
      cell: () => <StatusBadge status="COMPLETED" />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Returns & refunds"
        description="Take goods back against a sale, choose what returns to shelf, and settle the customer by account credit or cash."
        actions={
          <Button size="sm" render={<Link href="/returns/new" />}>
            <Plus className="size-4" aria-hidden />
            New return
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Returns today"
          value={formatNumber(todayCount)}
          hint="Customer returns processed"
          icon={Undo2}
          tone={todayCount > 0 ? "info" : "default"}
        />
        <StatCard
          label="Refunded this month"
          value={formatMoney(refundedMonth._sum.refundAmount)}
          hint="Account credit plus cash refunds"
          icon={ClipboardList}
          tone="warning"
        />
        <StatCard
          label="Held in quarantine"
          value={formatQuantity(quarantined._sum.quantity)}
          hint="Returned this month, not sellable"
          icon={ShieldAlert}
          tone={toNumber(quarantined._sum.quantity) > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Written off"
          value={formatQuantity(disposed._sum.quantity)}
          hint="Returned and disposed this month"
          icon={PackageX}
          tone={toNumber(disposed._sum.quantity) > 0 ? "danger" : "success"}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        toolbar={
          <form method="get" action="/returns" className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <TableToolbar className="min-w-0 flex-1">
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search return, sale or customer…"
                  className="h-9 pl-8"
                  aria-label="Search returns"
                />
              </div>
              <Button type="submit" variant="outline" size="sm">
                <Search className="size-4" aria-hidden />
                Search
              </Button>
              {q ? (
                <Button variant="ghost" size="sm" render={<Link href="/returns" />}>
                  Clear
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
              basePath="/returns"
              searchParams={filters}
            />
          ) : null
        }
        emptyTitle="No returns yet"
        emptyDescription="Refunds and exchanges appear here once a sale line is returned."
        emptyAction={
          <Button size="sm" render={<Link href="/returns/new" />}>
            <ShieldCheck className="size-4" aria-hidden />
            Process a return
          </Button>
        }
      />
    </div>
  );
}

export default function ReturnsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
      <ReturnsContent searchParams={searchParams} />
    </Suspense>
  );
}
