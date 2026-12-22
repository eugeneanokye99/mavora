import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  CalendarDays,
  CreditCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ReceiptText,
  ShieldCheck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CUSTOMER_CATEGORY_LABELS,
  type CustomerCategory,
} from "@/lib/validation/customer";
import { SALE_PAYMENT_METHOD_LABELS, type SalePaymentMethod } from "@/lib/validation/sale";
import { setCustomerStatusAction } from "../actions";
import { CustomerPaymentForm } from "./payment-form";

type SearchParams = Record<string, string | string[] | undefined>;

type SaleRow = {
  id: string;
  number: string;
  soldAt: Date;
  status: string;
  total: unknown;
  amountPaid: unknown;
  balanceDue: unknown;
};

type LedgerEntry = {
  key: string;
  at: Date;
  kind: string;
  reference: string;
  href?: string;
  debit: number;
  credit: number;
  running: number;
};

const LEDGER_WINDOW = 40;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function Detail({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 py-1.5">
      {Icon ? <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : null}
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="truncate text-sm text-foreground">{children}</div>
      </div>
    </div>
  );
}

async function CustomerDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePagePermission("customer:read");
  const canWrite = userCan(user, "customer:write");

  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const updated = first(query.updated) === "1";
  const payment = first(query.payment) ?? "";

  const customer = await prisma.customer.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      name: true,
      phone: true,
      email: true,
      address: true,
      category: true,
      creditLimit: true,
      balance: true,
      nhisNumber: true,
      notes: true,
      isActive: true,
      createdAt: true,
      _count: { select: { sales: true, patients: true } },
      patients: {
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        take: 12,
        select: {
          id: true,
          reference: true,
          firstName: true,
          lastName: true,
          phone: true,
        },
      },
    },
  });

  if (!customer) notFound();

  const [sales, payments, totals] = await Promise.all([
    prisma.sale.findMany({
      where: { customerId: id },
      orderBy: { soldAt: "asc" },
      select: {
        id: true,
        number: true,
        soldAt: true,
        status: true,
        total: true,
        amountPaid: true,
        balanceDue: true,
      },
    }),
    prisma.payment.findMany({
      where: {
        customerId: id,
        direction: "IN",
        status: "CONFIRMED",
        method: { not: "CUSTOMER_CREDIT" },
      },
      orderBy: { paidAt: "asc" },
      select: {
        id: true,
        reference: true,
        saleId: true,
        method: true,
        amount: true,
        paidAt: true,
        sale: { select: { id: true, number: true } },
      },
    }),
    prisma.sale.aggregate({
      where: { customerId: id },
      _sum: { total: true, balanceDue: true },
      _count: { _all: true },
    }),
  ]);

  const balance = toNumber(customer.balance);
  const creditLimit = toNumber(customer.creditLimit);
  const availableCredit = Math.max(0, creditLimit - balance);
  const lifetimeSales = toNumber(totals._sum.total);
  const overLimit = creditLimit > 0 && balance > creditLimit;

  const entries = [
    ...sales.map((sale) => ({
      key: `sale-${sale.id}`,
      at: sale.soldAt,
      kind: "Sale",
      reference: sale.number,
      href: `/sales/${sale.id}`,
      debit: toNumber(sale.total),
      credit: 0,
    })),
    ...payments.map((entry) => ({
      key: `payment-${entry.id}`,
      at: entry.paidAt,
      kind: entry.saleId ? "Sale payment" : "Account payment",
      reference: entry.reference,
      href: entry.sale ? `/sales/${entry.sale.id}` : undefined,
      debit: 0,
      credit: toNumber(entry.amount),
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime() || (a.debit > 0 ? -1 : 1));

  let running = 0;
  const withRunning: LedgerEntry[] = [];
  for (const entry of entries) {
    running += entry.debit - entry.credit;
    withRunning.push({ ...entry, running });
  }

  const ledgerBalance = running;
  const ledgerRows = withRunning.slice(-LEDGER_WINDOW).reverse();
  const balanceMismatch = Math.abs(ledgerBalance - balance) > 0.005;

  const recentSales = [...sales].sort((a, b) => b.soldAt.getTime() - a.soldAt.getTime()).slice(0, 8);

  const saleColumns: DataColumn<SaleRow>[] = [
    {
      key: "sale",
      header: "Sale",
      cell: (sale) => (
        <div className="min-w-0">
          <Link
            href={`/sales/${sale.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {sale.number}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDateTime(sale.soldAt)}
          </span>
        </div>
      ),
    },
    {
      key: "paid",
      header: "Paid",
      align: "right",
      hideBelow: "md",
      cell: (sale) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatMoney(sale.amountPaid)}
        </span>
      ),
    },
    {
      key: "balance",
      header: "Balance",
      align: "right",
      hideBelow: "sm",
      cell: (sale) => {
        const due = toNumber(sale.balanceDue);
        return (
          <span className={cn("tabular text-sm", due > 0 && "font-medium text-foreground")}>
            {formatMoney(due)}
          </span>
        );
      },
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (sale) => <span className="tabular text-sm">{formatMoney(sale.total)}</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      hideBelow: "lg",
      cell: (sale) => <StatusBadge status={sale.status} />,
    },
  ];

  const ledgerColumns: DataColumn<LedgerEntry>[] = [
    {
      key: "when",
      header: "When",
      cell: (entry) => (
        <div className="min-w-0">
          <span className="block text-sm">{formatDateTime(entry.at)}</span>
          <span className="block text-xs text-muted-foreground">{entry.kind}</span>
        </div>
      ),
    },
    {
      key: "reference",
      header: "Reference",
      hideBelow: "md",
      cell: (entry) =>
        entry.href ? (
          <Link
            href={entry.href}
            className="font-mono text-xs text-foreground hover:text-primary"
          >
            {entry.reference}
          </Link>
        ) : (
          <span className="font-mono text-xs text-muted-foreground">{entry.reference}</span>
        ),
    },
    {
      key: "charge",
      header: "Charge",
      align: "right",
      cell: (entry) => (
        <span className="tabular text-sm">
          {entry.debit > 0 ? formatMoney(entry.debit) : "—"}
        </span>
      ),
    },
    {
      key: "paid",
      header: "Payment",
      align: "right",
      cell: (entry) => (
        <span className="tabular text-sm text-success">
          {entry.credit > 0 ? formatMoney(entry.credit) : "—"}
        </span>
      ),
    },
    {
      key: "running",
      header: "Balance",
      align: "right",
      cell: (entry) => (
        <span className={cn("tabular text-sm", entry.running > 0 && "font-medium")}>
          {formatMoney(entry.running)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={customer.name}
        description={`${customer.number} · ${
          CUSTOMER_CATEGORY_LABELS[customer.category as CustomerCategory] ?? customer.category
        }`}
        backHref="/customers"
        backLabel="Customers"
        actions={
          <>
            {canWrite ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/customers/${customer.id}/edit`} />}
              >
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            ) : null}
            {canWrite ? (
              <ConfirmAction
                action={setCustomerStatusAction}
                fields={{ id: customer.id, status: customer.isActive ? "inactive" : "active" }}
                trigger={customer.isActive ? "Deactivate" : "Reactivate"}
                triggerVariant={customer.isActive ? "destructive" : "outline"}
                triggerSize="sm"
                title={customer.isActive ? "Deactivate this customer?" : "Reactivate this customer?"}
                description={
                  customer.isActive
                    ? "The account keeps its history and outstanding balance, but cannot buy on credit or be selected at the till."
                    : "The customer can buy on credit again, up to their credit limit."
                }
                confirmLabel={customer.isActive ? "Deactivate" : "Reactivate"}
                destructive={customer.isActive}
              />
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Customer created.</span> The account number{" "}
          <span className="font-mono">{customer.number}</span> was allocated automatically.
        </div>
      ) : null}
      {updated ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Customer updated.</span> The changes were written to the
          audit trail.
        </div>
      ) : null}
      {payment ? (
        <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Payment recorded.</span> Receipt{" "}
          <span className="font-mono">{payment}</span> was allocated and the balance updated.
        </div>
      ) : null}

      {!customer.isActive ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            This account is inactive. It keeps its history and balance but cannot be selected for
            credit sales at the till.
          </p>
        </div>
      ) : null}

      {overLimit ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            The outstanding balance is above the credit limit. Further credit sales will be
            blocked until a payment is recorded.
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Outstanding balance"
          value={formatMoney(balance)}
          hint={`${formatMoney(creditLimit)} credit limit`}
          icon={Wallet}
          tone={overLimit ? "danger" : balance > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Available credit"
          value={formatMoney(availableCredit)}
          hint={creditLimit > 0 ? "Remaining before the limit" : "Cash account only"}
          icon={CreditCard}
          tone={availableCredit > 0 ? "info" : "default"}
        />
        <StatCard
          label="Lifetime sales"
          value={formatMoney(lifetimeSales)}
          hint={`${formatNumber(totals._count._all)} sale${totals._count._all === 1 ? "" : "s"}`}
          icon={ReceiptText}
        />
        <StatCard
          label="Account status"
          value={customer.isActive ? "Active" : "Inactive"}
          hint={`Added ${formatDate(customer.createdAt)}`}
          icon={ShieldCheck}
          tone={customer.isActive ? "success" : "warning"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          {canWrite && balance > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wallet className="size-4 text-muted-foreground" aria-hidden />
                  Record a payment
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CustomerPaymentForm customerId={customer.id} defaultAmount={balance.toFixed(2)} />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Recent sales</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={saleColumns}
                rows={recentSales}
                getRowKey={(sale) => sale.id}
                emptyTitle="No sales yet"
                emptyDescription="Sales made to this customer will appear here."
                className="rounded-none border-0"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="gap-1">
              <CardTitle>Account ledger</CardTitle>
              <p className="text-xs text-muted-foreground">
                {entries.length > LEDGER_WINDOW
                  ? `Showing the latest ${LEDGER_WINDOW} of ${formatNumber(entries.length)} entries. Opening balance is included in each running total.`
                  : "Charges and payments in date order, with the running balance."}
              </p>
            </CardHeader>
            <CardContent className="space-y-2 p-0 pb-3">
              <DataTable
                columns={ledgerColumns}
                rows={ledgerRows}
                getRowKey={(entry) => entry.key}
                emptyTitle="No ledger entries"
                emptyDescription="Sales and payments will appear here once the account is used."
                className="rounded-none border-0"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 text-xs">
                <span className="text-muted-foreground">
                  Ledger balance: <span className="font-medium text-foreground">{formatMoney(ledgerBalance)}</span>
                </span>
                <span className="text-muted-foreground">
                  Stored balance:{" "}
                  <span className="font-medium text-foreground">{formatMoney(balance)}</span>
                </span>
              </div>
              {balanceMismatch ? (
                <p className="px-3 text-xs text-warning">
                  The ledger and the stored balance differ. A manager should reconcile this
                  account from the audit trail.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserRound className="size-4 text-muted-foreground" aria-hidden />
                Contact
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border py-1">
              <Detail label="Phone" icon={Phone}>
                {customer.phone ?? "—"}
              </Detail>
              <Detail label="Email" icon={Mail}>
                {customer.email ?? "—"}
              </Detail>
              <Detail label="Address" icon={MapPin}>
                {customer.address ?? "—"}
              </Detail>
              <Detail label="NHIS number">{customer.nhisNumber ?? "—"}</Detail>
              <Detail label="Added" icon={CalendarDays}>
                {formatDate(customer.createdAt)}
              </Detail>
              {customer.notes ? <Detail label="Notes">{customer.notes}</Detail> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4 text-muted-foreground" aria-hidden />
                Linked patients
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {customer.patients.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No patient records are linked. Link one from the patient form when registering a
                  patient.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {customer.patients.map((patient) => (
                    <li key={patient.id} className="flex items-center justify-between gap-2">
                      <Link
                        href={`/patients/${patient.id}`}
                        className="min-w-0 truncate text-sm text-foreground hover:text-primary"
                      >
                        {patient.firstName} {patient.lastName}
                      </Link>
                      <span className="shrink-0 font-mono text-[0.7rem] text-muted-foreground">
                        {patient.reference}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {customer._count.patients > customer.patients.length ? (
                <p className="text-xs text-muted-foreground">
                  +{formatNumber(customer._count.patients - customer.patients.length)} more
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment history</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {payments.length === 0 ? (
                <p className="text-xs text-muted-foreground">No payments recorded yet.</p>
              ) : (
                <ul className="space-y-2">
                  {[...payments]
                    .reverse()
                    .slice(0, 8)
                    .map((entry) => (
                      <li key={entry.id} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {formatMoney(entry.amount)}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {SALE_PAYMENT_METHOD_LABELS[entry.method as SalePaymentMethod] ??
                              entry.method}{" "}
                            · {formatDate(entry.paidAt)}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[0.7rem] text-muted-foreground">
                          {entry.reference}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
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
      <CustomerDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
