import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ReceiptText, RotateCcw } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDateTime, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import {
  SALE_PAYMENT_METHOD_LABELS,
  type SalePaymentMethod,
} from "@/lib/validation/sale";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PrintButton } from "./print-button";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function SaleContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePagePermission("sale:read");

  const { id } = await params;
  const filters = await searchParams;
  const created = first(filters.created) === "1";

  const [sale, profile] = await Promise.all([
    prisma.sale.findUnique({
      where: { id },
      select: {
        id: true,
        number: true,
        status: true,
        soldAt: true,
        subtotal: true,
        discountTotal: true,
        taxTotal: true,
        total: true,
        amountPaid: true,
        balanceDue: true,
        currency: true,
        notes: true,
        customer: { select: { name: true, phone: true, nhisNumber: true } },
        patient: { select: { firstName: true, lastName: true } },
        cashier: { select: { name: true } },
        prescription: { select: { reference: true } },
        payments: {
          orderBy: { paidAt: "asc" },
          select: {
            id: true,
            reference: true,
            method: true,
            amount: true,
            providerReference: true,
          },
        },
        items: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            description: true,
            quantity: true,
            unitPrice: true,
            discountAmount: true,
            lineTotal: true,
            product: { select: { sku: true, unit: true } },
            batches: {
              select: {
                id: true,
                quantity: true,
                batch: {
                  select: { batchNumber: true, expiryDate: true },
                },
              },
            },
          },
        },
        returns: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            number: true,
            status: true,
            reason: true,
            refundAmount: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.pharmacyProfile.findUnique({ where: { id: "default" } }),
  ]);

  if (!sale) notFound();

  const changeDue = Math.max(0, toNumber(sale.amountPaid) - toNumber(sale.total));
  const balanceDue = toNumber(sale.balanceDue);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="no-print">
        <PageHeader
          backHref="/sales"
          backLabel="All sales"
          title="Sales receipt"
          description={`${sale.number} · ${formatDateTime(sale.soldAt)}`}
          actions={
            <>
              <PrintButton />
              {sale.status !== "VOIDED" && userCan(user, "sale:refund") ? (
                <Button variant="outline" size="sm" render={<Link href={`/returns/new?saleId=${sale.id}`} />}>
                  <RotateCcw className="size-4" aria-hidden />
                  Return items
                </Button>
              ) : null}
              <Button size="sm" render={<Link href="/pos" />}>
                <ReceiptText className="size-4" aria-hidden />
                New sale
              </Button>
            </>
          }
        />
      </div>

      {created ? (
        <div className="no-print flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Sale completed.</span>
          <span>
            {changeDue > 0
              ? `Give the customer ${formatMoney(changeDue)} change.`
              : balanceDue > 0
                ? `${formatMoney(balanceDue)} was added to the customer's credit balance.`
                : "The receipt is ready to print."}
          </span>
        </div>
      ) : null}

      <article className="rounded-xl border border-border bg-card p-5 shadow-xs sm:p-7">
        <header className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-0.5">
            <h2 className="font-heading text-lg font-semibold text-foreground">
              {profile?.name ?? "Mavora Pharmacy"}
            </h2>
            {profile?.address ? (
              <p className="text-xs text-muted-foreground">
                {profile.address}
                {profile.city ? `, ${profile.city}` : ""}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {[profile?.phone, profile?.email].filter(Boolean).join(" · ") || "—"}
            </p>
            {profile?.licenseNumber ? (
              <p className="text-xs text-muted-foreground">
                Pharmacy licence {profile.licenseNumber}
              </p>
            ) : null}
          </div>

          <div className="space-y-1 text-left sm:text-right">
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Receipt
            </span>
            <p className="font-heading text-base font-semibold text-foreground">
              {sale.number}
            </p>
            <p className="text-xs text-muted-foreground">{formatDateTime(sale.soldAt)}</p>
            <p className="text-xs text-muted-foreground">Served by {sale.cashier.name}</p>
            <div className="pt-1 sm:flex sm:justify-end">
              <StatusBadge status={sale.status} />
            </div>
          </div>
        </header>

        <section className="grid gap-3 border-b border-border py-4 text-xs sm:grid-cols-2">
          <div className="space-y-0.5">
            <p className="font-medium tracking-wide text-muted-foreground uppercase">
              Customer
            </p>
            <p className="text-sm text-foreground">{sale.customer?.name ?? "Walk-in customer"}</p>
            {sale.customer?.phone ? (
              <p className="text-muted-foreground">{sale.customer.phone}</p>
            ) : null}
            {sale.customer?.nhisNumber ? (
              <p className="text-muted-foreground">NHIS {sale.customer.nhisNumber}</p>
            ) : null}
          </div>

          <div className="space-y-0.5 sm:text-right">
            {sale.patient ? (
              <>
                <p className="font-medium tracking-wide text-muted-foreground uppercase">
                  Patient
                </p>
                <p className="text-sm text-foreground">
                  {sale.patient.firstName} {sale.patient.lastName}
                </p>
              </>
            ) : null}
            {sale.prescription ? (
              <p className="text-muted-foreground">
                Prescription {sale.prescription.reference}
              </p>
            ) : null}
          </div>
        </section>

        <section className="py-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs tracking-wide text-muted-foreground uppercase">
                <th className="py-2 text-left font-medium">Item</th>
                <th className="py-2 text-right font-medium">Qty</th>
                <th className="hidden py-2 text-right font-medium sm:table-cell">Price</th>
                <th className="py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item) => (
                <tr key={item.id} className="border-b border-border/60 align-top">
                  <td className="py-2.5 pr-2">
                    <p className="font-medium text-foreground">{item.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.product.sku}
                      {toNumber(item.discountAmount) > 0
                        ? ` · discount ${formatMoney(item.discountAmount)}`
                        : ""}
                    </p>
                    {item.batches.length > 0 ? (
                      <p className="mt-0.5 text-[0.65rem] text-muted-foreground">
                        {item.batches
                          .map(
                            (entry) =>
                              `${entry.batch.batchNumber} (${formatQuantity(entry.quantity)})`,
                          )
                          .join(" · ")}
                      </p>
                    ) : null}
                  </td>
                  <td className="tabular py-2.5 text-right">
                    {formatQuantity(item.quantity)} {item.product.unit}
                  </td>
                  <td className="tabular hidden py-2.5 text-right sm:table-cell">
                    {formatMoney(item.unitPrice)}
                  </td>
                  <td className="tabular py-2.5 text-right font-medium">
                    {formatMoney(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="ml-auto w-full max-w-xs space-y-1 border-t border-border pt-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular">{formatMoney(sale.subtotal)}</span>
          </div>
          {toNumber(sale.discountTotal) > 0 ? (
            <div className="flex justify-between text-success">
              <span>Discount</span>
              <span className="tabular">−{formatMoney(sale.discountTotal)}</span>
            </div>
          ) : null}
          {toNumber(sale.taxTotal) > 0 ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax</span>
              <span className="tabular">{formatMoney(sale.taxTotal)}</span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-border pt-1 font-heading text-base font-semibold">
            <span>Total</span>
            <span className="tabular">{formatMoney(sale.total)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Paid</span>
            <span className="tabular">{formatMoney(sale.amountPaid)}</span>
          </div>
          {changeDue > 0 ? (
            <div className="flex justify-between text-success">
              <span>Change</span>
              <span className="tabular">{formatMoney(changeDue)}</span>
            </div>
          ) : null}
          {balanceDue > 0 ? (
            <div className="flex justify-between font-medium text-warning">
              <span>Balance due</span>
              <span className="tabular">{formatMoney(balanceDue)}</span>
            </div>
          ) : null}
        </section>

        <section className="mt-4 space-y-1.5 border-t border-border pt-3">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Payments
          </p>
          {sale.payments.filter((payment) => payment.method !== "CUSTOMER_CREDIT").length ===
          0 ? (
            <p className="text-xs text-muted-foreground">
              No payment recorded — this sale is fully on credit.
            </p>
          ) : (
            <ul className="space-y-1 text-sm">
              {sale.payments
                .filter((payment) => payment.method !== "CUSTOMER_CREDIT")
                .map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-muted-foreground">
                      {SALE_PAYMENT_METHOD_LABELS[payment.method as SalePaymentMethod] ??
                        "Customer credit"}
                      {payment.providerReference ? ` · ${payment.providerReference}` : ""}
                    </span>
                    <span className="tabular shrink-0">{formatMoney(payment.amount)}</span>
                  </li>
                ))}
            </ul>
          )}
        </section>

        {sale.notes ? (
          <section className="mt-4 border-t border-border pt-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Notes
            </p>
            <p className="text-sm text-foreground">{sale.notes}</p>
          </section>
        ) : null}

        {sale.returns.length > 0 ? (
          <section className="mt-4 space-y-1.5 border-t border-border pt-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Returns
            </p>
            <ul className="space-y-1 text-sm">
              {sale.returns.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3">
                  <Link
                    href={`/returns/${entry.id}`}
                    className="min-w-0 truncate text-muted-foreground hover:text-primary"
                  >
                    <span className="font-mono text-foreground">{entry.number}</span>
                    <span className="text-muted-foreground"> · {entry.reason}</span>
                  </Link>
                  <span className="tabular shrink-0">{formatMoney(entry.refundAmount)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <footer className="mt-5 border-t border-border pt-3 text-center text-xs text-muted-foreground">
          <p>{profile?.receiptFooter ?? "Thank you for choosing Mavora Pharmacy."}</p>
          <p className="mt-1">
            Goods are not returnable once opened. Keep this receipt for any exchange.
          </p>
        </footer>
      </article>

      <div className="no-print">
        <Button variant="ghost" size="sm" render={<Link href="/sales" />}>
          <ArrowLeft className="size-4" aria-hidden />
          Back to sales
        </Button>
      </div>
    </div>
  );
}

export default function SalePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl space-y-4">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-[36rem] w-full rounded-xl" />
        </div>
      }
    >
      <SaleContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
