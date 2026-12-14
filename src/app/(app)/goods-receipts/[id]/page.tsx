import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, PackageCheck, ReceiptText, Truck } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDate, formatDateTime, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type ReceiptItemRow = {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  manufacturingDate: Date | null;
  quantity: unknown;
  rejectedQuantity: unknown;
  unitCost: unknown;
  sellingPrice: unknown;
  product: { id: string; name: string; sku: string; unit: string };
  batch: { id: string; status: string } | null;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function GoodsReceiptDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePagePermission("goods_receipt:read");
  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";

  const receipt = await prisma.goodsReceipt.findUnique({
    where: { id },
    include: {
      supplier: { select: { id: true, name: true, code: true, phone: true, status: true } },
      purchaseOrder: { select: { id: true, number: true, status: true } },
      receivedBy: { select: { name: true } },
      items: {
        orderBy: { id: "asc" },
        include: {
          product: { select: { id: true, name: true, sku: true, unit: true } },
          batch: { select: { id: true, status: true } },
        },
      },
    },
  });

  if (!receipt) notFound();

  const invoice = receipt.invoiceNumber
    ? await prisma.supplierInvoice.findUnique({
        where: {
          supplierId_number: {
            supplierId: receipt.supplierId,
            number: receipt.invoiceNumber,
          },
        },
        select: { id: true, number: true, amount: true, amountPaid: true, status: true, dueDate: true },
      })
    : null;

  const acceptedUnits = receipt.items.reduce(
    (sum, item) => sum + Math.max(0, toNumber(item.quantity) - toNumber(item.rejectedQuantity)),
    0,
  );
  const rejectedUnits = receipt.items.reduce(
    (sum, item) => sum + toNumber(item.rejectedQuantity),
    0,
  );
  const goodsValue = receipt.items.reduce((sum, item) => {
    const accepted = Math.max(0, toNumber(item.quantity) - toNumber(item.rejectedQuantity));
    return sum + accepted * toNumber(item.unitCost);
  }, 0);

  const columns: DataColumn<ReceiptItemRow>[] = [
    {
      key: "product",
      header: "Product",
      cell: (item) => (
        <div className="min-w-0">
          <Link
            href={`/products/${item.product.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {item.product.name}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {item.product.sku} · batch{" "}
            <span className="font-mono">{item.batchNumber}</span>
          </span>
        </div>
      ),
    },
    {
      key: "expiry",
      header: "Expiry",
      hideBelow: "sm",
      cell: (item) => (
        <div>
          <span className="block text-sm">{formatDate(item.expiryDate)}</span>
          {item.manufacturingDate ? (
            <span className="block text-xs text-muted-foreground">
              Made {formatDate(item.manufacturingDate)}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "received",
      header: "Received",
      align: "right",
      cell: (item) => (
        <span className="tabular text-sm">
          {formatQuantity(item.quantity)} {item.product.unit}
        </span>
      ),
    },
    {
      key: "rejected",
      header: "Rejected",
      align: "right",
      hideBelow: "md",
      cell: (item) => (
        <span
          className={cn(
            "tabular text-sm",
            toNumber(item.rejectedQuantity) > 0 ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {formatQuantity(item.rejectedQuantity)}
        </span>
      ),
    },
    {
      key: "accepted",
      header: "Accepted",
      align: "right",
      cell: (item) => {
        const accepted = Math.max(
          0,
          toNumber(item.quantity) - toNumber(item.rejectedQuantity),
        );
        return (
          <span className="tabular text-sm font-medium">
            {formatQuantity(accepted)} {item.product.unit}
          </span>
        );
      },
    },
    {
      key: "cost",
      header: "Unit cost",
      align: "right",
      hideBelow: "lg",
      cell: (item) => (
        <span className="tabular text-sm text-muted-foreground">{formatMoney(item.unitCost)}</span>
      ),
    },
    {
      key: "value",
      header: "Value",
      align: "right",
      cell: (item) => {
        const accepted = Math.max(
          0,
          toNumber(item.quantity) - toNumber(item.rejectedQuantity),
        );
        return (
          <span className="tabular text-sm">
            {formatMoney(accepted * toNumber(item.unitCost))}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={receipt.number}
        description={`${receipt.supplier.name} · received ${formatDateTime(receipt.receivedAt)}`}
        backHref="/goods-receipts"
        backLabel="Goods receipts"
        actions={
          <>
            {receipt.purchaseOrder ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/purchase-orders/${receipt.purchaseOrder.id}`} />}
              >
                <Truck className="size-4" aria-hidden />
                {receipt.purchaseOrder.number}
              </Button>
            ) : null}
            {invoice ? (
              <Button size="sm" render={<Link href={`/supplier-invoices/${invoice.id}`} />}>
                <ReceiptText className="size-4" aria-hidden />
                Invoice
              </Button>
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Goods received.</span> Stock batches and movements were
          created. The delivery cannot be edited afterwards.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Lines received"
          value={String(receipt.items.length)}
          hint={`${formatQuantity(acceptedUnits)} accepted units`}
          icon={PackageCheck}
        />
        <StatCard
          label="Goods value"
          value={formatMoney(goodsValue)}
          hint="Accepted units at cost"
          icon={FileText}
          tone="info"
        />
        <StatCard
          label="Rejected units"
          value={formatQuantity(rejectedUnits)}
          hint={rejectedUnits > 0 ? "Excluded from stock" : "Nothing rejected"}
          icon={PackageCheck}
          tone={rejectedUnits > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Supplier invoice"
          value={receipt.invoiceNumber ?? "Not supplied"}
          hint={invoice ? formatMoney(invoice.amount) : "No payable opened"}
          icon={ReceiptText}
          tone={invoice ? "default" : "warning"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <section className="space-y-2">
          <h2 className="font-heading text-sm font-semibold">Received batches</h2>
          <DataTable
            columns={columns}
            rows={receipt.items as ReceiptItemRow[]}
            getRowKey={(item) => item.id}
            emptyTitle="No items on this receipt"
          />
        </section>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Supplier</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Name">
                <Link href={`/suppliers/${receipt.supplier.id}`} className="hover:text-primary">
                  {receipt.supplier.name}
                </Link>
              </Detail>
              <Detail label="Code">{receipt.supplier.code}</Detail>
              <Detail label="Status">
                <StatusBadge status={receipt.supplier.status} />
              </Detail>
              <Detail label="Phone">{receipt.supplier.phone ?? "—"}</Detail>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Delivery record</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Status">
                <StatusBadge status={receipt.status} />
              </Detail>
              <Detail label="Received">{formatDateTime(receipt.receivedAt)}</Detail>
              <Detail label="Recorded by">{receipt.receivedBy.name}</Detail>
              <Detail label="Order">
                {receipt.purchaseOrder ? (
                  <Link
                    href={`/purchase-orders/${receipt.purchaseOrder.id}`}
                    className="hover:text-primary"
                  >
                    {receipt.purchaseOrder.number}
                  </Link>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Invoice date">{formatDate(receipt.invoiceDate)}</Detail>
              <Detail label="Invoice no.">{receipt.invoiceNumber ?? "—"}</Detail>
              {invoice ? (
                <Detail label="Invoice status">
                  <StatusBadge status={invoice.status} />
                </Detail>
              ) : null}
              {receipt.notes ? (
                <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
                  {receipt.notes}
                </p>
              ) : null}
              <Link
                href="/inventory/movements"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-1 w-full")}
              >
                Stock movements
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-sm text-foreground">{children}</span>
    </div>
  );
}

async function GoodsReceiptDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <GoodsReceiptDetailContent params={params} searchParams={searchParams} />;
}

export default function GoodsReceiptDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <GoodsReceiptDetailRoute params={params} searchParams={searchParams} />
    </Suspense>
  );
}
