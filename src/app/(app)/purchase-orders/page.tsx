import { Suspense } from "react";
import Link from "next/link";
import {
  ClipboardCheck,
  ClipboardList,
  Clock,
  Plus,
  Search,
  SlidersHorizontal,
  Truck,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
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

type OrderRow = {
  id: string;
  number: string;
  status: string;
  orderDate: Date;
  expectedDate: Date | null;
  total: unknown;
  supplier: { id: string; name: string; code: string };
  _count: { items: number };
};

const PAGE_SIZE = 20;
const OPEN_STATUSES = ["SUBMITTED", "APPROVED", "PARTIALLY_RECEIVED"] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function PurchaseOrdersContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("purchase_order:read");
  const canWrite = userCan(user, "purchase_order:write");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const status = first(filters.status) ?? "";
  const supplierId = first(filters.supplier) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { number: { contains: q, mode: "insensitive" as const } },
            { supplier: { name: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(status ? { status: status as "DRAFT" | "SUBMITTED" | "APPROVED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" | "REJECTED" } : {}),
    ...(supplierId ? { supplierId } : {}),
  };

  const [orders, total, drafts, awaiting, openOrders, committed, suppliers] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        number: true,
        status: true,
        orderDate: true,
        expectedDate: true,
        total: true,
        supplier: { select: { id: true, name: true, code: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.purchaseOrder.count({ where }),
    prisma.purchaseOrder.count({ where: { status: "DRAFT" } }),
    prisma.purchaseOrder.count({ where: { status: "SUBMITTED" } }),
    prisma.purchaseOrder.count({ where: { status: { in: ["APPROVED", "PARTIALLY_RECEIVED"] } } }),
    prisma.purchaseOrder.aggregate({
      where: { status: { in: [...OPEN_STATUSES] } },
      _sum: { total: true },
    }),
    prisma.supplier.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const columns: DataColumn<OrderRow>[] = [
    {
      key: "number",
      header: "Order",
      cell: (order) => (
        <div className="min-w-0">
          <Link
            href={`/purchase-orders/${order.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {order.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDate(order.orderDate)} · {order._count.items} line
            {order._count.items === 1 ? "" : "s"}
          </span>
        </div>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (order) => (
        <div className="min-w-0">
          <Link
            href={`/suppliers/${order.supplier.id}`}
            className="block max-w-56 truncate text-sm text-foreground hover:text-primary"
          >
            {order.supplier.name}
          </Link>
          <span className="block text-xs text-muted-foreground">{order.supplier.code}</span>
        </div>
      ),
    },
    {
      key: "expected",
      header: "Expected",
      hideBelow: "md",
      cell: (order) => (
        <span className="text-sm text-muted-foreground">{formatDate(order.expectedDate)}</span>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (order) => (
        <span className="tabular text-sm font-medium">{formatMoney(order.total)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (order) => <StatusBadge status={order.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (order) => (
        <Link
          href={`/purchase-orders/${order.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          View
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || status || supplierId);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase orders"
        description="Order stock from suppliers, approve it, then receive the delivery."
        actions={
          canWrite ? (
            <Button size="sm" render={<Link href="/purchase-orders/new" />}>
              <Plus className="size-4" aria-hidden />
              New order
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting approval"
          value={formatNumber(awaiting)}
          hint="Submitted and waiting for a manager"
          icon={Clock}
          tone={awaiting > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Open orders"
          value={formatNumber(openOrders)}
          hint="Approved or partly received"
          icon={Truck}
          tone="info"
        />
        <StatCard
          label="Committed value"
          value={formatMoney(committed._sum.total)}
          hint="Open orders not yet fully received"
          icon={ClipboardCheck}
        />
        <StatCard
          label="Drafts"
          value={formatNumber(drafts)}
          hint="Not yet submitted"
          icon={ClipboardList}
        />
      </div>

      <DataTable
        columns={columns}
        rows={orders as OrderRow[]}
        getRowKey={(order) => order.id}
        emptyTitle={hasFilters ? "No orders match your filters" : "No purchase orders yet"}
        emptyDescription={
          hasFilters
            ? "Try another status, supplier or search term."
            : canWrite
              ? "Raise your first order to bring stock in."
              : "A procurement officer or manager can create purchase orders."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/purchase-orders" />}>
              Clear filters
            </Button>
          ) : canWrite ? (
            <Button size="sm" render={<Link href="/purchase-orders/new" />}>
              <Plus className="size-4" aria-hidden />
              New purchase order
            </Button>
          ) : undefined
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
                  placeholder="Search order number or supplier…"
                  className="h-9 pl-8"
                  aria-label="Search purchase orders"
                />
              </div>
              <NativeSelect
                name="supplier"
                defaultValue={supplierId}
                className="sm:w-48"
                aria-label="Filter by supplier"
              >
                <option value="">All suppliers</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                name="status"
                defaultValue={status}
                className="sm:w-44"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="SUBMITTED">Awaiting approval</option>
                <option value="APPROVED">Approved</option>
                <option value="PARTIALLY_RECEIVED">Partially received</option>
                <option value="RECEIVED">Received</option>
                <option value="CANCELLED">Cancelled</option>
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
                  render={<Link href="/purchase-orders" />}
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
              basePath="/purchase-orders"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function PurchaseOrdersPage({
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
      <PurchaseOrdersContent searchParams={searchParams} />
    </Suspense>
  );
}
