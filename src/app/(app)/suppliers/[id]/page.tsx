import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Banknote,
  ClipboardList,
  Mail,
  MapPin,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  Undo2,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatDateTime, formatMoney, formatNumber, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SUPPLIER_TYPE_LABELS } from "@/lib/validation/procurement";
import { setSupplierStatusAction } from "../actions";

type RecentOrder = {
  id: string;
  number: string;
  status: string;
  orderDate: Date;
  expectedDate: Date | null;
  total: unknown;
  _count: { items: number };
};

type RecentReceipt = {
  id: string;
  number: string;
  receivedAt: Date;
  invoiceNumber: string | null;
};

type RecentInvoice = {
  id: string;
  number: string;
  issueDate: Date;
  dueDate: Date | null;
  amount: unknown;
  amountPaid: unknown;
  status: string;
};

async function SupplierDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePagePermission("supplier:read");
  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const updated = first(query.updated) === "1";

  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: {
      _count: {
        select: { purchaseOrders: true, goodsReceipts: true, invoices: true },
      },
      purchaseOrders: {
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          number: true,
          status: true,
          orderDate: true,
          expectedDate: true,
          total: true,
          _count: { select: { items: true } },
        },
      },
      goodsReceipts: {
        orderBy: { receivedAt: "desc" },
        take: 5,
        select: { id: true, number: true, receivedAt: true, invoiceNumber: true },
      },
      invoices: {
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          number: true,
          issueDate: true,
          dueDate: true,
          amount: true,
          amountPaid: true,
          status: true,
        },
      },
      returns: {
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          number: true,
          status: true,
          reason: true,
          total: true,
          createdAt: true,
          _count: { select: { items: true } },
        },
      },
    },
  });

  if (!supplier) notFound();

  const [payables, lifetime] = await Promise.all([
    prisma.supplierInvoice.aggregate({
      where: {
        supplierId: supplier.id,
        status: { in: ["OPEN", "PARTIALLY_PAID", "OVERDUE"] },
      },
      _sum: { amount: true, amountPaid: true },
    }),
    prisma.supplierInvoice.aggregate({
      where: { supplierId: supplier.id, status: { not: "CANCELLED" } },
      _sum: { amount: true },
    }),
  ]);

  const outstanding = toNumber(payables._sum.amount) - toNumber(payables._sum.amountPaid);
  const canWrite = userCan(user, "supplier:write");
  const canOrder = userCan(user, "purchase_order:write");
  const canReturn = userCan(user, "supplier_return:write");
  const isActive = supplier.status === "ACTIVE";
  const isBlacklisted = supplier.status === "BLACKLISTED";

  const orderColumns: DataColumn<RecentOrder>[] = [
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
      cell: (order) => <span className="tabular text-sm">{formatMoney(order.total)}</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (order) => <StatusBadge status={order.status} />,
    },
  ];

  const invoiceColumns: DataColumn<RecentInvoice>[] = [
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
        title={supplier.name}
        description={`${supplier.code} · ${SUPPLIER_TYPE_LABELS[supplier.supplierType] ?? supplier.supplierType}`}
        backHref="/suppliers"
        backLabel="Suppliers"
        actions={
          <>
            {canOrder && isActive ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/purchase-orders/new?supplier=${supplier.id}`} />}
              >
                <Plus className="size-4" aria-hidden />
                New order
              </Button>
            ) : null}
            {canWrite ? (
              <Button size="sm" render={<Link href={`/suppliers/${supplier.id}/edit`} />}>
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            ) : null}
            {canWrite && !isBlacklisted ? (
              <ConfirmAction
                action={setSupplierStatusAction}
                fields={{ id: supplier.id, status: isActive ? "INACTIVE" : "ACTIVE" }}
                trigger={isActive ? "Deactivate" : "Reactivate"}
                triggerVariant="outline"
                triggerSize="sm"
                title={isActive ? "Deactivate this supplier?" : "Reactivate this supplier?"}
                description={
                  isActive
                    ? "Inactive suppliers keep their history but cannot receive new orders or deliveries."
                    : "The supplier will be available for new purchase orders again."
                }
                confirmLabel={isActive ? "Deactivate" : "Reactivate"}
                destructive={isActive}
              />
            ) : null}
            {canWrite && !isBlacklisted ? (
              <ConfirmAction
                action={setSupplierStatusAction}
                fields={{ id: supplier.id, status: "BLACKLISTED" }}
                trigger="Blacklist"
                triggerVariant="ghost"
                triggerSize="sm"
                title="Blacklist this supplier?"
                description="No new purchase orders or deliveries will be accepted for this supplier. Financial history is unchanged."
                confirmLabel="Blacklist supplier"
              />
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Supplier added.</span> You can raise a purchase order when
          you are ready.
        </div>
      ) : null}

      {updated ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Supplier updated.</span> The changes were written to the
          audit trail.
        </div>
      ) : null}

      {!isActive ? (
        <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          This supplier is {supplier.status.toLowerCase()}.{" "}
          {isBlacklisted
            ? "All new purchasing is blocked."
            : "Reactivate it before raising new orders or receiving goods."}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Purchase orders"
          value={formatNumber(supplier._count.purchaseOrders)}
          hint={`${formatNumber(supplier._count.goodsReceipts)} deliveries`}
          icon={ClipboardList}
        />
        <StatCard
          label="Lifetime invoiced"
          value={formatMoney(lifetime._sum.amount)}
          hint={`${formatNumber(supplier._count.invoices)} invoices on record`}
          icon={PackageCheck}
          tone="info"
        />
        <StatCard
          label="Outstanding payable"
          value={formatMoney(outstanding)}
          hint={outstanding > 0 ? "Owed to this supplier" : "Account settled"}
          icon={Banknote}
          tone={outstanding > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Payment terms"
          value={supplier.paymentTermsDays === 0 ? "On delivery" : `${supplier.paymentTermsDays} days`}
          hint="Applied to new supplier invoices"
          icon={Banknote}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-semibold">Recent purchase orders</h2>
              <Link
                href={`/purchase-orders?supplier=${supplier.id}`}
                className="text-xs font-medium text-primary hover:underline"
              >
                All orders
              </Link>
            </div>
            <DataTable
              columns={orderColumns}
              rows={supplier.purchaseOrders as RecentOrder[]}
              getRowKey={(order) => order.id}
              emptyTitle="No purchase orders yet"
              emptyDescription={
                isActive
                  ? "Raise an order when you next need stock."
                  : "Only active suppliers can receive new orders."
              }
              emptyAction={
                canOrder && isActive ? (
                  <Button
                    size="sm"
                    render={<Link href={`/purchase-orders/new?supplier=${supplier.id}`} />}
                  >
                    New purchase order
                  </Button>
                ) : undefined
              }
            />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-semibold">Recent invoices</h2>
              <Link
                href={`/supplier-invoices?supplier=${supplier.id}`}
                className="text-xs font-medium text-primary hover:underline"
              >
                All invoices
              </Link>
            </div>
            <DataTable
              columns={invoiceColumns}
              rows={supplier.invoices as RecentInvoice[]}
              getRowKey={(invoice) => invoice.id}
              emptyTitle="No supplier invoices"
              emptyDescription="An invoice is opened automatically when a delivery records an invoice number."
            />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-semibold">Recent returns</h2>
              <Link
                href={`/supplier-returns?q=${encodeURIComponent(supplier.name)}`}
                className="text-xs font-medium text-primary hover:underline"
              >
                All returns
              </Link>
            </div>
            <DataTable
              columns={[
                {
                  key: "number",
                  header: "Return",
                  cell: (entry: {
                    id: string;
                    number: string;
                    reason: string;
                    createdAt: Date;
                    _count: { items: number };
                  }) => (
                    <div className="min-w-0">
                      <Link
                        href={`/supplier-returns/${entry.id}`}
                        className="block truncate font-medium text-foreground hover:text-primary"
                      >
                        {entry.number}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatDate(entry.createdAt)} · {entry._count.items} batch
                        {entry._count.items === 1 ? "" : "es"}
                      </span>
                    </div>
                  ),
                },
                {
                  key: "reason",
                  header: "Reason",
                  hideBelow: "md",
                  cell: (entry: { reason: string }) => (
                    <span className="block max-w-xs truncate text-sm text-muted-foreground">{entry.reason}</span>
                  ),
                },
                {
                  key: "total",
                  header: "Value",
                  align: "right",
                  cell: (entry: { total: unknown }) => (
                    <span className="tabular text-sm">{formatMoney(entry.total)}</span>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  align: "right",
                  cell: (entry: { status: string }) => <StatusBadge status={entry.status} />,
                },
              ]}
              rows={
                supplier.returns as Array<{
                  id: string;
                  number: string;
                  status: string;
                  reason: string;
                  total: unknown;
                  createdAt: Date;
                  _count: { items: number };
                }>
              }
              getRowKey={(entry) => entry.id}
              emptyTitle="No returns to this supplier"
              emptyDescription="Draft a supplier return when damaged or incorrect goods need to go back."
              emptyAction={
                canReturn ? (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<Link href={`/supplier-returns/new?supplierId=${supplier.id}`} />}
                  >
                    <Undo2 className="size-4" aria-hidden />
                    New return
                  </Button>
                ) : undefined
              }
            />
          </section>

          <Card>
            <CardHeader>
              <CardTitle>Recent deliveries</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {(supplier.goodsReceipts as RecentReceipt[]).length === 0 ? (
                <p className="px-4 pb-2 text-sm text-muted-foreground">
                  No goods received from this supplier yet.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {(supplier.goodsReceipts as RecentReceipt[]).map((receipt) => (
                    <li key={receipt.id} className="flex items-center justify-between gap-3 px-4 py-2">
                      <div className="min-w-0">
                        <Link
                          href={`/goods-receipts/${receipt.id}`}
                          className="block truncate text-sm font-medium text-foreground hover:text-primary"
                        >
                          {receipt.number}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {formatDateTime(receipt.receivedAt)}
                          {receipt.invoiceNumber ? ` · invoice ${receipt.invoiceNumber}` : ""}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground">Received</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Contact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Contact">{supplier.contactName ?? "—"}</Detail>
              <Detail label="Phone">
                {supplier.phone ? (
                  <a href={`tel:${supplier.phone}`} className="inline-flex items-center gap-1 hover:text-primary">
                    <Phone className="size-3.5" aria-hidden />
                    {supplier.phone}
                  </a>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Email">
                {supplier.email ? (
                  <a
                    href={`mailto:${supplier.email}`}
                    className="inline-flex items-center gap-1 break-all hover:text-primary"
                  >
                    <Mail className="size-3.5 shrink-0" aria-hidden />
                    {supplier.email}
                  </a>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Address">
                {supplier.address ? (
                  <span className="inline-flex items-start gap-1 text-left">
                    <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>
                      {supplier.address}
                      {supplier.city ? `, ${supplier.city}` : ""}
                      {supplier.region ? `, ${supplier.region}` : ""}
                    </span>
                  </span>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="TIN">{supplier.tin ?? "—"}</Detail>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Trading record</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Status">
                <StatusBadge status={supplier.status} />
              </Detail>
              <Detail label="Type">
                {SUPPLIER_TYPE_LABELS[supplier.supplierType] ?? supplier.supplierType}
              </Detail>
              <Detail label="Terms">
                {supplier.paymentTermsDays === 0
                  ? "Payment on delivery"
                  : `${supplier.paymentTermsDays} days`}
              </Detail>
              <Detail label="Added">{formatDate(supplier.createdAt)}</Detail>
              {supplier.notes ? (
                <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
                  {supplier.notes}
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

async function SupplierDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <SupplierDetailContent params={params} searchParams={searchParams} />;
}

export default function SupplierDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <SupplierDetailRoute params={params} searchParams={searchParams} />
    </Suspense>
  );
}
