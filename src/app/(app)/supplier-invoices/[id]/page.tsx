import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Banknote, CalendarClock, ReceiptText, Truck } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatDateTime, formatMoney, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SUPPLIER_PAYMENT_METHOD_LABELS } from "@/lib/validation/procurement";
import { SupplierPaymentForm } from "../supplier-payment-form";

type AllocationRow = {
  id: string;
  amount: unknown;
  payment: {
    id: string;
    reference: string;
    method: string;
    paidAt: Date;
    notes: string | null;
  };
};

async function SupplierInvoiceDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePagePermission("supplier_payment:read");
  const { id } = await params;

  const invoice = await prisma.supplierInvoice.findUnique({
    where: { id },
    include: {
      supplier: {
        select: {
          id: true,
          name: true,
          code: true,
          phone: true,
          status: true,
          paymentTermsDays: true,
        },
      },
      purchaseOrder: { select: { id: true, number: true, status: true } },
      allocations: {
        orderBy: { payment: { paidAt: "desc" } },
        include: {
          payment: {
            select: { id: true, reference: true, method: true, paidAt: true, notes: true },
          },
        },
      },
    },
  });

  if (!invoice) notFound();

  const amount = toNumber(invoice.amount);
  const paid = toNumber(invoice.amountPaid);
  const balance = amount - paid;
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const isOverdue =
    invoice.dueDate !== null &&
    new Date(invoice.dueDate) < today &&
    invoice.status !== "PAID" &&
    invoice.status !== "CANCELLED";
  const canPay = userCan(user, "supplier_payment:write") && balance > 0 && invoice.status !== "CANCELLED";

  const columns: DataColumn<AllocationRow>[] = [
    {
      key: "reference",
      header: "Payment",
      cell: (allocation) => (
        <div className="min-w-0">
          <span className="block truncate font-medium text-foreground">
            {allocation.payment.reference}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDateTime(allocation.payment.paidAt)}
          </span>
        </div>
      ),
    },
    {
      key: "method",
      header: "Method",
      hideBelow: "sm",
      cell: (allocation) => (
        <span className="text-sm text-muted-foreground">
          {SUPPLIER_PAYMENT_METHOD_LABELS[allocation.payment.method] ?? allocation.payment.method}
        </span>
      ),
    },
    {
      key: "notes",
      header: "Notes",
      hideBelow: "lg",
      cell: (allocation) => (
        <span className="block max-w-48 truncate text-sm text-muted-foreground">
          {allocation.payment.notes ?? "—"}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      cell: (allocation) => (
        <span className="tabular text-sm font-medium">{formatMoney(allocation.amount)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Invoice ${invoice.number}`}
        description={`${invoice.supplier.name} · issued ${formatDate(invoice.issueDate)}`}
        backHref="/supplier-invoices"
        backLabel="Supplier invoices"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              render={<Link href={`/suppliers/${invoice.supplier.id}`} />}
            >
              <ReceiptText className="size-4" aria-hidden />
              Supplier
            </Button>
            {invoice.purchaseOrder ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/purchase-orders/${invoice.purchaseOrder.id}`} />}
              >
                <Truck className="size-4" aria-hidden />
                {invoice.purchaseOrder.number}
              </Button>
            ) : null}
          </>
        }
      />

      {isOverdue ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <span className="font-medium">This invoice is overdue.</span> Payment was due{" "}
          {formatDate(invoice.dueDate)}.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Invoice amount"
          value={formatMoney(amount)}
          hint={`${invoice.allocations.length} payment${invoice.allocations.length === 1 ? "" : "s"}`}
          icon={ReceiptText}
        />
        <StatCard
          label="Paid"
          value={formatMoney(paid)}
          hint={paid > 0 ? "Recorded against this invoice" : "No payment yet"}
          icon={Banknote}
          tone={paid > 0 ? "success" : "default"}
        />
        <StatCard
          label="Balance"
          value={formatMoney(balance)}
          hint={balance > 0 ? "Still payable" : "Settled in full"}
          icon={Banknote}
          tone={balance > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Due date"
          value={formatDate(invoice.dueDate)}
          hint={
            invoice.supplier.paymentTermsDays === 0
              ? "Payment on delivery"
              : `${invoice.supplier.paymentTermsDays}-day terms`
          }
          icon={CalendarClock}
          tone={isOverdue ? "danger" : "default"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <section className="space-y-2">
            <h2 className="font-heading text-sm font-semibold">Payment history</h2>
            <DataTable
              columns={columns}
              rows={invoice.allocations as AllocationRow[]}
              getRowKey={(allocation) => allocation.id}
              emptyTitle="No payments recorded"
              emptyDescription="Use the form to record the first payment against this invoice."
            />
          </section>

          {canPay ? (
            <Card>
              <CardHeader>
                <CardTitle>Record a payment</CardTitle>
              </CardHeader>
              <CardContent>
                <SupplierPaymentForm
                  invoiceId={invoice.id}
                  outstanding={balance.toFixed(2)}
                  defaultPaidAt={new Date().toISOString().slice(0, 10)}
                />
              </CardContent>
            </Card>
          ) : balance <= 0 && invoice.status !== "CANCELLED" ? (
            <Card>
              <CardContent className="pt-4 text-sm text-success">
                This invoice is fully paid. No further payment can be recorded.
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Invoice record</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Status">
                <StatusBadge status={invoice.status} />
              </Detail>
              <Detail label="Invoice no.">
                <span className="font-mono text-xs">{invoice.number}</span>
              </Detail>
              <Detail label="Issued">{formatDate(invoice.issueDate)}</Detail>
              <Detail label="Due">{formatDate(invoice.dueDate)}</Detail>
              <Detail label="Order">
                {invoice.purchaseOrder ? (
                  <Link
                    href={`/purchase-orders/${invoice.purchaseOrder.id}`}
                    className="hover:text-primary"
                  >
                    {invoice.purchaseOrder.number}
                  </Link>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Supplier">
                <Link href={`/suppliers/${invoice.supplier.id}`} className="hover:text-primary">
                  {invoice.supplier.name}
                </Link>
              </Detail>
              <Detail label="Created">{formatDateTime(invoice.createdAt)}</Detail>
              {invoice.notes ? (
                <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
                  {invoice.notes}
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

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-sm text-foreground">{children}</span>
    </div>
  );
}

async function SupplierInvoiceDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  return <SupplierInvoiceDetailContent params={params} />;
}

export default function SupplierInvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <SupplierInvoiceDetailRoute params={params} />
    </Suspense>
  );
}
