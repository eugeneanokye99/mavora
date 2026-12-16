import { Suspense } from "react";
import Link from "next/link";
import { PackageMinus, Plus, Search, Store, Truck, Undo2 } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatMoney, formatNumber, toNumber } from "@/lib/format";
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

type SupplierReturnRow = {
  id: string;
  number: string;
  reason: string;
  status: string;
  total: string;
  createdAt: Date;
  supplier: { id: string; name: string; code: string };
  lines: number;
  createdByName: string;
};

const PAGE_SIZE = 20;
const STATUSES = ["DRAFT", "COMPLETED", "CANCELLED"] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function SupplierReturnsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("supplier_return:write");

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
            { number: { contains: q, mode: "insensitive" as const } },
            { reason: { contains: q, mode: "insensitive" as const } },
            { supplier: { name: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(status ? { status: status as (typeof STATUSES)[number] } : {}),
  };

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [returns, total, drafts, completedValue, completedLines] = await Promise.all([
    prisma.supplierReturn.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        number: true,
        reason: true,
        status: true,
        total: true,
        createdAt: true,
        createdById: true,
        supplier: { select: { id: true, name: true, code: true } },
        items: { select: { id: true } },
      },
    }),
    prisma.supplierReturn.count({ where }),
    prisma.supplierReturn.count({ where: { status: "DRAFT" } }),
    prisma.supplierReturn.aggregate({
      where: { status: "COMPLETED", createdAt: { gte: since } },
      _sum: { total: true },
    }),
    prisma.supplierReturnItem.count({
      where: { supplierReturn: { status: "COMPLETED", createdAt: { gte: since } } },
    }),
  ]);

  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(returns.map((entry) => entry.createdById))] } },
    select: { id: true, name: true },
  });
  const userNameById = new Map(users.map((user) => [user.id, user.name]));

  const rows: SupplierReturnRow[] = returns.map((entry) => ({
    id: entry.id,
    number: entry.number,
    reason: entry.reason,
    status: entry.status,
    total: entry.total.toString(),
    createdAt: entry.createdAt,
    supplier: entry.supplier,
    lines: entry.items.length,
    createdByName: userNameById.get(entry.createdById) ?? "Unknown user",
  }));

  const columns: DataColumn<SupplierReturnRow>[] = [
    {
      key: "return",
      header: "Return",
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/supplier-returns/${row.id}`}
            className="block truncate font-mono text-sm font-medium text-foreground hover:text-primary"
          >
            {row.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">{row.reason}</span>
        </div>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      hideBelow: "sm",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate text-sm">{row.supplier.name}</span>
          <span className="block truncate font-mono text-xs text-muted-foreground">
            {row.supplier.code}
          </span>
        </div>
      ),
    },
    {
      key: "lines",
      header: "Batches",
      align: "right",
      hideBelow: "md",
      cell: (row) => <span className="tabular text-sm">{formatNumber(row.lines)}</span>,
    },
    {
      key: "total",
      header: "Cost value",
      align: "right",
      cell: (row) => <span className="tabular text-sm font-medium">{formatMoney(row.total)}</span>,
    },
    {
      key: "created",
      header: "Drafted",
      hideBelow: "lg",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate text-sm">{row.createdByName}</span>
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
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (row) => (
        <Link
          href={`/supplier-returns/${row.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          {row.status === "DRAFT" ? "Review" : "View"}
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Supplier returns"
        description="Send damaged, expired or over-supplied stock back to the supplier. Stock only moves when the return is completed."
        backHref="/suppliers"
        backLabel="Suppliers"
        actions={
          <Button size="sm" render={<Link href="/supplier-returns/new" />}>
            <Plus className="size-4" aria-hidden />
            New supplier return
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open drafts"
          value={formatNumber(drafts)}
          hint="Waiting to leave the shelf"
          icon={PackageMinus}
          tone={drafts > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Returned value (30d)"
          value={formatMoney(completedValue._sum.total)}
          hint="Cost value of completed returns"
          icon={Truck}
          tone="info"
        />
        <StatCard
          label="Batches returned (30d)"
          value={formatNumber(completedLines)}
          hint="Completed return lines"
          icon={Undo2}
          tone="default"
        />
        <StatCard
          label="Suppliers"
          value={formatNumber(new Set(rows.map((row) => row.supplier.id)).size)}
          hint="With returns in this view"
          icon={Store}
          tone="default"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        toolbar={
          <form
            method="get"
            action="/supplier-returns"
            className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <TableToolbar className="min-w-0 flex-1">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search return, supplier or reason…"
                  className="h-9 pl-8"
                  aria-label="Search supplier returns"
                />
              </div>
              <NativeSelect
                name="status"
                defaultValue={status}
                className="sm:w-40"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                {STATUSES.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry.charAt(0) + entry.slice(1).toLowerCase()}
                  </option>
                ))}
              </NativeSelect>
              <Button type="submit" variant="outline" size="sm">
                <Search className="size-4" aria-hidden />
                Filter
              </Button>
              {q || status ? (
                <Button variant="ghost" size="sm" render={<Link href="/supplier-returns" />}>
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
              basePath="/supplier-returns"
              searchParams={filters}
            />
          ) : null
        }
        emptyTitle="No supplier returns"
        emptyDescription="Draft a return when goods need to go back to a supplier."
        emptyAction={
          <Button size="sm" render={<Link href="/supplier-returns/new" />}>
            <Plus className="size-4" aria-hidden />
            Draft a return
          </Button>
        }
      />
    </div>
  );
}

export default function SupplierReturnsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <SupplierReturnsContent searchParams={searchParams} />
    </Suspense>
  );
}
