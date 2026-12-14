import { Suspense } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  FileText,
  Search,
  SlidersHorizontal,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatMoney, formatNumber, toNumber } from "@/lib/format";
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

type InvoiceRow = {
  id: string;
  number: string;
  issueDate: Date;
  dueDate: Date | null;
  amount: unknown;
  amountPaid: unknown;
  status: string;
  supplier: { id: string; name: string; code: string };
  purchaseOrder: { id: string; number: string } | null;
};

const PAGE_SIZE = 20;
const UNPAID_STATUSES = ["OPEN", "PARTIALLY_PAID", "OVERDUE"] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function startOfToday(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

async function SupplierInvoicesContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("supplier_payment:read");
  const canPay = userCan(user, "supplier_payment:write");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const status = first(filters.status) ?? "";
  const supplierId = first(filters.supplier) ?? "";
  const overdueOnly = first(filters.overdue) === "1";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const today = startOfToday();
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const where = {
    ...(q
      ? {
          OR: [
            { number: { contains: q, mode: "insensitive" as const } },
            { supplier: { name: { contains: q, mode: "insensitive" as const } } },
            { purchaseOrder: { number: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(status
      ? {
          status: status as "OPEN" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED",
        }
      : {}),
    ...(supplierId ? { supplierId } : {}),
    ...(overdueOnly
      ? { dueDate: { lt: today }, status: { in: [...UNPAID_STATUSES] } }
      : {}),
  };

  const [invoices, total, outstanding, overdue, paidThisMonth, suppliers, unpaidCount] =
    await Promise.all([
      prisma.supplierInvoice.findMany({
        where,
        orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          number: true,
          issueDate: true,
          dueDate: true,
          amount: true,
          amountPaid: true,
          status: true,
          supplier: { select: { id: true, name: true, code: true } },
          purchaseOrder: { select: { id: true, number: true } },
        },
      }),
      prisma.supplierInvoice.count({ where }),
      prisma.supplierInvoice.aggregate({
        where: { status: { in: [...UNPAID_STATUSES] } },
        _sum: { amount: true, amountPaid: true },
      }),
      prisma.supplierInvoice.aggregate({
        where: { dueDate: { lt: today }, status: { in: ["OPEN", "PARTIALLY_PAID"] } },
        _sum: { amount: true, amountPaid: true },
      }),
      prisma.supplierPayment.aggregate({
        where: { paidAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
      prisma.supplierInvoice.count({
        where: { status: { in: [...UNPAID_STATUSES] } },
      }),
    ]);

  const outstandingTotal =
    toNumber(outstanding._sum.amount) - toNumber(outstanding._sum.amountPaid);
  const overdueTotal = toNumber(overdue._sum.amount) - toNumber(overdue._sum.amountPaid);

  const columns: DataColumn<InvoiceRow>[] = [
    {
      key: "invoice",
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
            {invoice.purchaseOrder
              ? `${invoice.supplier.name} · ${invoice.purchaseOrder.number}`
              : invoice.supplier.name}
          </span>
        </div>
      ),
    },
    {
      key: "issue",
      header: "Issued",
      hideBelow: "lg",
      cell: (invoice) => (
        <span className="text-sm text-muted-foreground">{formatDate(invoice.issueDate)}</span>
      ),
    },
    {
      key: "due",
      header: "Due",
      cell: (invoice) => {
        const isOverdue =
          invoice.dueDate !== null &&
          new Date(invoice.dueDate) < today &&
          invoice.status !== "PAID" &&
          invoice.status !== "CANCELLED";

        return (
          <span
            className={cn(
              "text-sm",
              isOverdue ? "font-medium text-destructive" : "text-muted-foreground",
            )}
          >
            {formatDate(invoice.dueDate)}
            {isOverdue ? " · overdue" : ""}
          </span>
        );
      },
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      hideBelow: "sm",
      cell: (invoice) => <span className="tabular text-sm">{formatMoney(invoice.amount)}</span>,
    },
    {
      key: "paid",
      header: "Paid",
      align: "right",
      hideBelow: "md",
      cell: (invoice) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatMoney(invoice.amountPaid)}
        </span>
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
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (invoice) => (
        <Link
          href={`/supplier-invoices/${invoice.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          {canPay ? "Pay" : "View"}
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || status || supplierId || overdueOnly);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Supplier invoices"
        description="Payables created from goods receipts, with payment history."
        actions={
          <Button variant="outline" size="sm" render={<Link href="/goods-receipts" />}>
            Goods receipts
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Outstanding"
          value={formatMoney(outstandingTotal)}
          hint={`${formatNumber(unpaidCount)} unpaid invoices`}
          icon={Banknote}
          tone={outstandingTotal > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Overdue"
          value={formatMoney(overdueTotal)}
          hint="Past the supplier payment term"
          icon={AlertTriangle}
          tone={overdueTotal > 0 ? "danger" : "success"}
        />
        <StatCard
          label="Paid this month"
          value={formatMoney(paidThisMonth._sum.amount)}
          hint="Supplier payments recorded"
          icon={CalendarClock}
          tone="info"
        />
        <StatCard
          label="Invoices on record"
          value={formatNumber(total)}
          hint={hasFilters ? "Matching current filters" : "All suppliers"}
          icon={FileText}
        />
      </div>

      <DataTable
        columns={columns}
        rows={invoices as InvoiceRow[]}
        getRowKey={(invoice) => invoice.id}
        emptyTitle={hasFilters ? "No invoices match your filters" : "No supplier invoices yet"}
        emptyDescription={
          hasFilters
            ? "Try another supplier, status or search term."
            : "Invoices are opened automatically when a delivery records the supplier invoice number."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/supplier-invoices" />}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" render={<Link href="/goods-receipts" />}>
              View goods receipts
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
                  placeholder="Invoice, order or supplier…"
                  className="h-9 pl-8"
                  aria-label="Search supplier invoices"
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
                className="sm:w-40"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="OPEN">Open</option>
                <option value="PARTIALLY_PAID">Partially paid</option>
                <option value="PAID">Paid</option>
                <option value="OVERDUE">Overdue</option>
                <option value="CANCELLED">Cancelled</option>
              </NativeSelect>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  name="overdue"
                  value="1"
                  defaultChecked={overdueOnly}
                  className="size-3.5 rounded border-input"
                />
                Overdue only
              </label>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  render={<Link href="/supplier-invoices" />}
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
              basePath="/supplier-invoices"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function SupplierInvoicesPage({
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
      <SupplierInvoicesContent searchParams={searchParams} />
    </Suspense>
  );
}
