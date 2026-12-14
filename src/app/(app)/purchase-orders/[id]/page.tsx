import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CheckCheck,
  ClipboardCheck,
  FileText,
  PackageCheck,
  Pencil,
  Phone,
  Send,
  Truck,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatDateTime, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import {
  approvePurchaseOrderAction,
  cancelPurchaseOrderAction,
  submitPurchaseOrderAction,
} from "../actions";

type OrderItemRow = {
  id: string;
  quantity: unknown;
  receivedQuantity: unknown;
  unitCost: unknown;
  lineTotal: unknown;
  product: { id: string; name: string; sku: string; unit: string };
};

type ReceiptRow = {
  id: string;
  number: string;
  receivedAt: Date;
  invoiceNumber: string | null;
  receivedBy: { name: string };
  _count: { items: number };
};

type InvoiceRow = {
  id: string;
  number: string;
  dueDate: Date | null;
  amount: unknown;
  amountPaid: unknown;
  status: string;
};

const RECEIVABLE = ["APPROVED", "PARTIALLY_RECEIVED"];

async function PurchaseOrderDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePagePermission("purchase_order:read");
  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const updated = first(query.updated) === "1";

  const order = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: {
        select: {
          id: true,
          name: true,
          code: true,
          status: true,
          phone: true,
          paymentTermsDays: true,
        },
      },
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      items: {
        orderBy: { id: "asc" },
        include: { product: { select: { id: true, name: true, sku: true, unit: true } } },
      },
      receipts: {
        orderBy: { receivedAt: "desc" },
        select: {
          id: true,
          number: true,
          receivedAt: true,
          invoiceNumber: true,
          receivedBy: { select: { name: true } },
          _count: { select: { items: true } },
        },
      },
      invoices: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          number: true,
          dueDate: true,
          amount: true,
          amountPaid: true,
          status: true,
        },
      },
    },
  });

  if (!order) notFound();

  const orderedTotal = order.items.reduce((sum, item) => sum + toNumber(item.quantity), 0);
  const receivedTotal = order.items.reduce(
    (sum, item) => sum + toNumber(item.receivedQuantity),
    0,
  );
  const progress = orderedTotal > 0 ? Math.min(100, Math.round((receivedTotal / orderedTotal) * 100)) : 0;
  const canWrite = userCan(user, "purchase_order:write");
  const canApprove = userCan(user, "purchase_order:approve");
  const canReceive = userCan(user, "goods_receipt:write");
  const isDraft = order.status === "DRAFT";
  const isSubmitted = order.status === "SUBMITTED";
  const isReceivable = RECEIVABLE.includes(order.status);
  const canCancel =
    canWrite &&
    order.receipts.length === 0 &&
    ["DRAFT", "SUBMITTED", "APPROVED"].includes(order.status);

  const itemColumns: DataColumn<OrderItemRow>[] = [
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
            {item.product.sku}
          </span>
        </div>
      ),
    },
    {
      key: "ordered",
      header: "Ordered",
      align: "right",
      cell: (item) => (
        <span className="tabular text-sm">
          {formatQuantity(item.quantity)} {item.product.unit}
        </span>
      ),
    },
    {
      key: "received",
      header: "Received",
      align: "right",
      cell: (item) => {
        const received = toNumber(item.receivedQuantity);
        const ordered = toNumber(item.quantity);
        return (
          <span
            className={cn(
              "tabular text-sm",
              received >= ordered ? "font-medium text-success" : "text-muted-foreground",
            )}
          >
            {formatQuantity(received)}
          </span>
        );
      },
    },
    {
      key: "remaining",
      header: "Remaining",
      align: "right",
      hideBelow: "sm",
      cell: (item) => {
        const remaining = Math.max(
          0,
          toNumber(item.quantity) - toNumber(item.receivedQuantity),
        );
        return <span className="tabular text-sm text-muted-foreground">{formatQuantity(remaining)}</span>;
      },
    },
    {
      key: "cost",
      header: "Unit cost",
      align: "right",
      hideBelow: "md",
      cell: (item) => (
        <span className="tabular text-sm text-muted-foreground">{formatMoney(item.unitCost)}</span>
      ),
    },
    {
      key: "total",
      header: "Line total",
      align: "right",
      cell: (item) => <span className="tabular text-sm">{formatMoney(item.lineTotal)}</span>,
    },
  ];

  const receiptColumns: DataColumn<ReceiptRow>[] = [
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
      key: "items",
      header: "Lines",
      align: "right",
      hideBelow: "sm",
      cell: (receipt) => (
        <span className="tabular text-sm text-muted-foreground">{receipt._count.items}</span>
      ),
    },
    {
      key: "invoice",
      header: "Invoice",
      align: "right",
      hideBelow: "md",
      cell: (receipt) => (
        <span className="text-sm text-muted-foreground">{receipt.invoiceNumber ?? "—"}</span>
      ),
    },
  ];

  const invoiceColumns: DataColumn<InvoiceRow>[] = [
    {
      key: "number",
      header: "Invoice",
      cell: (invoice) => (
        <div className="min-w-0">
          <Link
            href={`/supplier-invoices/${invoice.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {invoice.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            Due {formatDate(invoice.dueDate)}
          </span>
        </div>
      ),
    },
    {
      key: "balance",
      header: "Balance",
      align: "right",
      cell: (invoice) => {
        const balance = toNumber(invoice.amount) - toNumber(invoice.amountPaid);
        return (
          <span className={cn("tabular text-sm", balance > 0 && "font-medium")}>
            {formatMoney(balance)}
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (invoice) => <StatusBadge status={invoice.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={order.number}
        description={`${order.supplier.name} · ordered ${formatDate(order.orderDate)}`}
        backHref="/purchase-orders"
        backLabel="Purchase orders"
        actions={
          <>
            {isDraft && canWrite ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/purchase-orders/${order.id}/edit`} />}
              >
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            ) : null}
            {isReceivable && canReceive ? (
              <Button size="sm" render={<Link href={`/purchase-orders/${order.id}/receive`} />}>
                <Truck className="size-4" aria-hidden />
                Receive goods
              </Button>
            ) : null}
            {isDraft && canWrite && order.items.length > 0 ? (
              <ConfirmAction
                action={submitPurchaseOrderAction}
                fields={{ id: order.id }}
                trigger={
                  <>
                    <Send className="size-4" aria-hidden />
                    Submit for approval
                  </>
                }
                triggerVariant="default"
                triggerSize="sm"
                title="Submit this order for approval?"
                description="The order becomes read-only until a manager approves or cancels it."
                confirmLabel="Submit order"
                destructive={false}
              />
            ) : null}
            {isSubmitted && canApprove ? (
              <ConfirmAction
                action={approvePurchaseOrderAction}
                fields={{ id: order.id }}
                trigger={
                  <>
                    <CheckCheck className="size-4" aria-hidden />
                    Approve
                  </>
                }
                triggerVariant="default"
                triggerSize="sm"
                title="Approve this purchase order?"
                description="Approval allows the pharmacy to receive stock against this order."
                confirmLabel="Approve order"
                destructive={false}
              />
            ) : null}
            {canCancel ? (
              <ConfirmAction
                action={cancelPurchaseOrderAction}
                fields={{ id: order.id }}
                trigger="Cancel order"
                triggerVariant="ghost"
                triggerSize="sm"
                title="Cancel this purchase order?"
                description="The order is kept for the audit trail but can no longer be received or approved."
                confirmLabel="Cancel order"
              />
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Draft order created.</span> Review the lines, then submit it
          for approval.
        </div>
      ) : null}

      {updated ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Draft updated.</span> Totals were recalculated.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Order total"
          value={formatMoney(order.total)}
          hint={`${order.items.length} line${order.items.length === 1 ? "" : "s"}`}
          icon={FileText}
        />
        <StatCard
          label="Received"
          value={`${progress}%`}
          hint={`${formatQuantity(receivedTotal)} of ${formatQuantity(orderedTotal)} units`}
          icon={PackageCheck}
          tone={progress === 100 ? "success" : progress > 0 ? "info" : "default"}
        />
        <StatCard
          label="Deliveries"
          value={String(order.receipts.length)}
          hint={formatDate(order.expectedDate) === "—" ? "No expected date" : `Expected ${formatDate(order.expectedDate)}`}
          icon={Truck}
        />
        <StatCard
          label="Status"
          value={order.status === "PARTIALLY_RECEIVED" ? "Partial" : order.status.charAt(0) + order.status.slice(1).toLowerCase()}
          hint={
            order.approvedBy
              ? `Approved by ${order.approvedBy.name}`
              : order.status === "SUBMITTED"
                ? "Waiting for approval"
                : "Not approved yet"
          }
          icon={ClipboardCheck}
          tone={order.status === "RECEIVED" ? "success" : order.status === "CANCELLED" ? "danger" : "default"}
        />
      </div>

      <div className="rounded-xl border border-border bg-card p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>Receiving progress</span>
          <span className="tabular">
            {formatQuantity(receivedTotal)} / {formatQuantity(orderedTotal)}
          </span>
        </div>
        <Progress value={progress} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <section className="space-y-2">
            <h2 className="font-heading text-sm font-semibold">Order lines</h2>
            <DataTable
              columns={itemColumns}
              rows={order.items as OrderItemRow[]}
              getRowKey={(item) => item.id}
              emptyTitle="No lines on this order"
            />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-semibold">Goods receipts</h2>
              <Link href="/goods-receipts" className="text-xs font-medium text-primary hover:underline">
                All receipts
              </Link>
            </div>
            <DataTable
              columns={receiptColumns}
              rows={order.receipts as ReceiptRow[]}
              getRowKey={(receipt) => receipt.id}
              emptyTitle="Nothing received yet"
              emptyDescription={
                isReceivable
                  ? "Receive goods when the supplier delivers."
                  : "Approved orders can receive deliveries."
              }
              emptyAction={
                isReceivable && canReceive ? (
                  <Button size="sm" render={<Link href={`/purchase-orders/${order.id}/receive`} />}>
                    Receive goods
                  </Button>
                ) : undefined
              }
            />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-semibold">Supplier invoices</h2>
              <Link
                href={`/supplier-invoices?supplier=${order.supplier.id}`}
                className="text-xs font-medium text-primary hover:underline"
              >
                All invoices
              </Link>
            </div>
            <DataTable
              columns={invoiceColumns}
              rows={order.invoices as InvoiceRow[]}
              getRowKey={(invoice) => invoice.id}
              emptyTitle="No invoice recorded"
              emptyDescription="Add the supplier invoice number when receiving this delivery."
            />
          </section>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Supplier</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Name">
                <Link href={`/suppliers/${order.supplier.id}`} className="hover:text-primary">
                  {order.supplier.name}
                </Link>
              </Detail>
              <Detail label="Code">{order.supplier.code}</Detail>
              <Detail label="Status">
                <StatusBadge status={order.supplier.status} />
              </Detail>
              <Detail label="Phone">
                {order.supplier.phone ? (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="size-3.5" aria-hidden />
                    {order.supplier.phone}
                  </span>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Terms">
                {order.supplier.paymentTermsDays === 0
                  ? "On delivery"
                  : `${order.supplier.paymentTermsDays} days`}
              </Detail>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Order record</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Status">
                <StatusBadge status={order.status} />
              </Detail>
              <Detail label="Order date">{formatDate(order.orderDate)}</Detail>
              <Detail label="Expected">{formatDate(order.expectedDate)}</Detail>
              <Detail label="Created by">{order.createdBy.name}</Detail>
              <Detail label="Submitted">
                {order.submittedAt ? formatDateTime(order.submittedAt) : "—"}
              </Detail>
              <Detail label="Approved">
                {order.approvedAt
                  ? `${formatDateTime(order.approvedAt)} · ${order.approvedBy?.name ?? ""}`
                  : "—"}
              </Detail>
              <Detail label="Currency">{order.currency}</Detail>
              {order.notes ? (
                <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
                  {order.notes}
                </p>
              ) : null}
              <Link
                href="/audit"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-1 w-full")}
              >
                View audit trail
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-sm text-foreground">{children}</span>
    </div>
  );
}

async function PurchaseOrderDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <PurchaseOrderDetailContent params={params} searchParams={searchParams} />;
}

export default function PurchaseOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <PurchaseOrderDetailRoute params={params} searchParams={searchParams} />
    </Suspense>
  );
}
