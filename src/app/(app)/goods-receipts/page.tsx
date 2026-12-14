import { Suspense } from "react";
import Link from "next/link";
import { CalendarClock, FileWarning, PackageCheck, Search, SlidersHorizontal } from "lucide-react";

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

type ReceiptRow = {
  id: string;
  number: string;
  receivedAt: Date;
  invoiceNumber: string | null;
  status: string;
  supplier: { id: string; name: string; code: string };
  purchaseOrder: { id: string; number: string } | null;
  receivedBy: { name: string };
  items: { quantity: unknown; rejectedQuantity: unknown; unitCost: unknown }[];
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function receiptValue(items: { quantity: unknown; rejectedQuantity: unknown; unitCost: unknown }[]) {
  return items.reduce((sum, item) => {
    const accepted = Math.max(
      0,
      toNumber(item.quantity) - toNumber(item.rejectedQuantity),
    );
    return sum + accepted * toNumber(item.unitCost);
  }, 0);
}

async function GoodsReceiptsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("goods_receipt:read");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const supplierId = first(filters.supplier) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const where = {
    ...(q
      ? {
          OR: [
            { number: { contains: q, mode: "insensitive" as const } },
            { invoiceNumber: { contains: q, mode: "insensitive" as const } },
            { supplier: { name: { contains: q, mode: "insensitive" as const } } },
            { purchaseOrder: { number: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(supplierId ? { supplierId } : {}),
  };

  const [receipts, total, monthReceipts, monthItems, awaitingInvoice, suppliers] =
    await Promise.all([
      prisma.goodsReceipt.findMany({
        where,
        orderBy: { receivedAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          number: true,
          receivedAt: true,
          invoiceNumber: true,
          status: true,
          supplier: { select: { id: true, name: true, code: true } },
          purchaseOrder: { select: { id: true, number: true } },
          receivedBy: { select: { name: true } },
          items: {
            select: { quantity: true, rejectedQuantity: true, unitCost: true },
          },
        },
      }),
      prisma.goodsReceipt.count({ where }),
      prisma.goodsReceipt.count({ where: { receivedAt: { gte: monthStart } } }),
      prisma.goodsReceiptItem.findMany({
        where: { goodsReceipt: { receivedAt: { gte: monthStart } } },
        select: { quantity: true, rejectedQuantity: true, unitCost: true },
      }),
      prisma.goodsReceipt.count({ where: { invoiceNumber: null } }),
      prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ]);

  const monthValue = receiptValue(monthItems);

  const columns: DataColumn<ReceiptRow>[] = [
    {
      key: "number",
      header: "Receipt",
      cell: (receipt) => (
        <div className="min-w-0">
          <Link
            href={`/goods-receipts/${receipt.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {receipt.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDateTime(receipt.receivedAt)} · {receipt.receivedBy.name}
          </span>
        </div>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (receipt) => (
        <div className="min-w-0">
          <Link
            href={`/suppliers/${receipt.supplier.id}`}
            className="block max-w-48 truncate text-sm text-foreground hover:text-primary"
          >
            {receipt.supplier.name}
          </Link>
          <span className="block text-xs text-muted-foreground">{receipt.supplier.code}</span>
        </div>
      ),
    },
    {
      key: "order",
      header: "Order",
      hideBelow: "md",
      cell: (receipt) =>
        receipt.purchaseOrder ? (
          <Link
            href={`/purchase-orders/${receipt.purchaseOrder.id}`}
            className="text-sm text-muted-foreground hover:text-primary"
          >
            {receipt.purchaseOrder.number}
          </Link>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      key: "invoice",
      header: "Invoice",
      hideBelow: "lg",
      cell: (receipt) => (
        <span className="text-sm text-muted-foreground">{receipt.invoiceNumber ?? "Not supplied"}</span>
      ),
    },
    {
      key: "lines",
      header: "Lines",
      align: "right",
      hideBelow: "sm",
      cell: (receipt) => (
        <span className="tabular text-sm text-muted-foreground">{receipt.items.length}</span>
      ),
    },
    {
      key: "value",
      header: "Value",
      align: "right",
      cell: (receipt) => (
        <span className="tabular text-sm font-medium">{formatMoney(receiptValue(receipt.items))}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      hideBelow: "sm",
      cell: (receipt) => <StatusBadge status={receipt.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (receipt) => (
        <Link
          href={`/goods-receipts/${receipt.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          View
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || supplierId);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Goods receipts"
        description="Deliveries received into stock, with batch and invoice traceability."
        actions={
          <Button variant="outline" size="sm" render={<Link href="/purchase-orders" />}>
            Purchase orders
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Receipts this month"
          value={formatNumber(monthReceipts)}
          hint="Deliveries booked in"
          icon={PackageCheck}
        />
        <StatCard
          label="Stock value received"
          value={formatMoney(monthValue)}
          hint="Accepted units at cost"
          icon={CalendarClock}
          tone="info"
        />
        <StatCard
          label="Awaiting invoice"
          value={formatNumber(awaitingInvoice)}
          hint="Receipts without an invoice number"
          icon={FileWarning}
          tone={awaitingInvoice > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Receipts on record"
          value={formatNumber(total)}
          hint={hasFilters ? "Matching current filters" : "All suppliers"}
          icon={PackageCheck}
        />
      </div>

      <DataTable
        columns={columns}
        rows={receipts as ReceiptRow[]}
        getRowKey={(receipt) => receipt.id}
        emptyTitle={hasFilters ? "No receipts match your filters" : "No goods received yet"}
        emptyDescription={
          hasFilters
            ? "Try another supplier or search term."
            : "Approve a purchase order, then receive its delivery to see it here."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/goods-receipts" />}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" render={<Link href="/purchase-orders" />}>
              View purchase orders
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
                  placeholder="Receipt, order, invoice or supplier…"
                  className="h-9 pl-8"
                  aria-label="Search goods receipts"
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
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/goods-receipts" />}>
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
              basePath="/goods-receipts"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function GoodsReceiptsPage({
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
      <GoodsReceiptsContent searchParams={searchParams} />
    </Suspense>
  );
}
