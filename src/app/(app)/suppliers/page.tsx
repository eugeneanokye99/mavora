import { Suspense } from "react";
import Link from "next/link";
import {
  Banknote,
  Building2,
  ClipboardList,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatMoney, formatNumber, toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { SUPPLIER_TYPE_LABELS } from "@/lib/validation/procurement";

type SearchParams = Record<string, string | string[] | undefined>;

type SupplierRow = {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  supplierType: string;
  paymentTermsDays: number;
  status: string;
  purchaseOrders: number;
  payable: number;
};

const PAGE_SIZE = 20;
const OPEN_INVOICE_STATUSES = ["OPEN", "PARTIALLY_PAID", "OVERDUE"] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function SuppliersContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("supplier:read");
  const canWrite = userCan(user, "supplier:write");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const status = first(filters.status) ?? "";
  const type = first(filters.type) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { code: { contains: q, mode: "insensitive" as const } },
            { contactName: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(status ? { status: status as "ACTIVE" | "INACTIVE" | "BLACKLISTED" } : {}),
    ...(type
      ? { supplierType: type as "MANUFACTURER" | "DISTRIBUTOR" | "WHOLESALER" | "RETAILER" | "OTHER" }
      : {}),
  };

  const [suppliers, total, allCount, activeCount, openOrders, invoiceTotals] = await Promise.all([
    prisma.supplier.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        code: true,
        name: true,
        contactName: true,
        phone: true,
        supplierType: true,
        paymentTermsDays: true,
        status: true,
        _count: { select: { purchaseOrders: true } },
      },
    }),
    prisma.supplier.count({ where }),
    prisma.supplier.count(),
    prisma.supplier.count({ where: { status: "ACTIVE" } }),
    prisma.purchaseOrder.count({
      where: { status: { in: ["SUBMITTED", "APPROVED", "PARTIALLY_RECEIVED"] } },
    }),
    prisma.supplierInvoice.aggregate({
      where: { status: { in: [...OPEN_INVOICE_STATUSES] } },
      _sum: { amount: true, amountPaid: true },
    }),
  ]);

  const payableRows = await prisma.supplierInvoice.groupBy({
    by: ["supplierId"],
    where: {
      supplierId: { in: suppliers.map((supplier) => supplier.id) },
      status: { in: [...OPEN_INVOICE_STATUSES] },
    },
    _sum: { amount: true, amountPaid: true },
  });

  const payableBySupplier = new Map(
    payableRows.map((row) => [
      row.supplierId,
      toNumber(row._sum.amount) - toNumber(row._sum.amountPaid),
    ]),
  );

  const rows: SupplierRow[] = suppliers.map((supplier) => ({
    id: supplier.id,
    code: supplier.code,
    name: supplier.name,
    contactName: supplier.contactName,
    phone: supplier.phone,
    supplierType: supplier.supplierType,
    paymentTermsDays: supplier.paymentTermsDays,
    status: supplier.status,
    purchaseOrders: supplier._count.purchaseOrders,
    payable: payableBySupplier.get(supplier.id) ?? 0,
  }));

  const outstanding =
    toNumber(invoiceTotals._sum.amount) - toNumber(invoiceTotals._sum.amountPaid);

  const columns: DataColumn<SupplierRow>[] = [
    {
      key: "supplier",
      header: "Supplier",
      cell: (supplier) => (
        <div className="min-w-0">
          <Link
            href={`/suppliers/${supplier.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {supplier.name}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {supplier.code}
            {supplier.contactName ? ` · ${supplier.contactName}` : ""}
          </span>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      hideBelow: "md",
      cell: (supplier) => (
        <span className="text-sm text-muted-foreground">
          {SUPPLIER_TYPE_LABELS[supplier.supplierType as keyof typeof SUPPLIER_TYPE_LABELS] ??
            supplier.supplierType}
        </span>
      ),
    },
    {
      key: "contact",
      header: "Phone",
      hideBelow: "lg",
      cell: (supplier) => (
        <span className="text-sm text-muted-foreground">{supplier.phone ?? "—"}</span>
      ),
    },
    {
      key: "terms",
      header: "Terms",
      align: "right",
      hideBelow: "xl",
      cell: (supplier) => (
        <span className="tabular text-sm text-muted-foreground">
          {supplier.paymentTermsDays === 0 ? "On delivery" : `${supplier.paymentTermsDays} days`}
        </span>
      ),
    },
    {
      key: "orders",
      header: "Orders",
      align: "right",
      hideBelow: "sm",
      cell: (supplier) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatNumber(supplier.purchaseOrders)}
        </span>
      ),
    },
    {
      key: "payable",
      header: "Payable",
      align: "right",
      cell: (supplier) => (
        <span
          className={cn(
            "tabular text-sm",
            supplier.payable > 0 ? "font-medium text-foreground" : "text-muted-foreground",
          )}
        >
          {formatMoney(supplier.payable)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (supplier) => <StatusBadge status={supplier.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (supplier) => (
        <Link
          href={`/suppliers/${supplier.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          View
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || status || type);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Suppliers"
        description="Manufacturers, distributors and wholesalers you buy from."
        actions={
          canWrite ? (
            <Button size="sm" render={<Link href="/suppliers/new" />}>
              <Plus className="size-4" aria-hidden />
              New supplier
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Suppliers"
          value={formatNumber(allCount)}
          hint={`${formatNumber(activeCount)} active`}
          icon={Building2}
        />
        <StatCard
          label="Open purchase orders"
          value={formatNumber(openOrders)}
          hint="Submitted, approved or partly received"
          icon={ClipboardList}
          tone="info"
        />
        <StatCard
          label="Outstanding payables"
          value={formatMoney(outstanding)}
          hint="Unpaid supplier invoices"
          icon={Banknote}
          tone={outstanding > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Compliance"
          value={`${formatNumber(activeCount)}/${formatNumber(allCount)}`}
          hint="Suppliers trading as active"
          icon={ShieldCheck}
          tone={activeCount === allCount ? "success" : "default"}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(supplier) => supplier.id}
        emptyTitle={hasFilters ? "No suppliers match your filters" : "No suppliers yet"}
        emptyDescription={
          hasFilters
            ? "Try a different search term, status or supplier type."
            : canWrite
              ? "Add your first supplier to start raising purchase orders."
              : "A procurement officer or manager can add suppliers."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/suppliers" />}>
              Clear filters
            </Button>
          ) : canWrite ? (
            <Button size="sm" render={<Link href="/suppliers/new" />}>
              <Plus className="size-4" aria-hidden />
              Add supplier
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
                  placeholder="Search name, code, contact or phone…"
                  className="h-9 pl-8"
                  aria-label="Search suppliers"
                />
              </div>
              <NativeSelect
                name="type"
                defaultValue={type}
                className="sm:w-40"
                aria-label="Filter by supplier type"
              >
                <option value="">All types</option>
                <option value="MANUFACTURER">Manufacturer</option>
                <option value="DISTRIBUTOR">Distributor</option>
                <option value="WHOLESALER">Wholesaler</option>
                <option value="RETAILER">Retailer</option>
                <option value="OTHER">Other</option>
              </NativeSelect>
              <NativeSelect
                name="status"
                defaultValue={status}
                className="sm:w-36"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="BLACKLISTED">Blacklisted</option>
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/suppliers" />}>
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
              basePath="/suppliers"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function SuppliersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
      <SuppliersContent searchParams={searchParams} />
    </Suspense>
  );
}
