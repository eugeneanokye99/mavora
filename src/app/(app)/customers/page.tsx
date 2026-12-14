import { Suspense } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CreditCard,
  Plus,
  Search,
  SlidersHorizontal,
  UserRound,
  Users,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatMoney, formatNumber, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CUSTOMER_CATEGORIES,
  CUSTOMER_CATEGORY_LABELS,
  type CustomerCategory,
} from "@/lib/validation/customer";

type SearchParams = Record<string, string | string[] | undefined>;

type CustomerRow = {
  id: string;
  number: string;
  name: string;
  phone: string | null;
  category: string;
  creditLimit: unknown;
  balance: unknown;
  isActive: boolean;
  sales: number;
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function CustomersContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("customer:read");
  const canWrite = userCan(user, "customer:write");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const requestedCategory = first(filters.category) ?? "";
  const category = CUSTOMER_CATEGORIES.includes(requestedCategory as CustomerCategory)
    ? requestedCategory
    : "";
  const status = first(filters.status) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { number: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(category ? { category: category as CustomerCategory } : {}),
    ...(status === "active" ? { isActive: true } : status === "inactive" ? { isActive: false } : {}),
  };

  const [customers, total, allCount, activeCount, balanceTotals, withBalance, overLimit] =
    await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: { name: "asc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          number: true,
          name: true,
          phone: true,
          category: true,
          creditLimit: true,
          balance: true,
          isActive: true,
          _count: { select: { sales: true } },
        },
      }),
      prisma.customer.count({ where }),
      prisma.customer.count(),
      prisma.customer.count({ where: { isActive: true } }),
      prisma.customer.aggregate({ _sum: { balance: true } }),
      prisma.customer.count({ where: { balance: { gt: 0 } } }),
      prisma.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::int AS count FROM "Customer" WHERE "balance" > "creditLimit"
      `,
    ]);

  const rows: CustomerRow[] = customers.map((customer) => ({
    id: customer.id,
    number: customer.number,
    name: customer.name,
    phone: customer.phone,
    category: customer.category,
    creditLimit: customer.creditLimit,
    balance: customer.balance,
    isActive: customer.isActive,
    sales: customer._count.sales,
  }));

  const outstanding = toNumber(balanceTotals._sum.balance);
  const overLimitCount = Number(overLimit[0]?.count ?? 0);

  const columns: DataColumn<CustomerRow>[] = [
    {
      key: "customer",
      header: "Customer",
      cell: (customer) => (
        <div className="min-w-0">
          <Link
            href={`/customers/${customer.id}`}
            className="block truncate font-medium text-foreground hover:text-primary"
          >
            {customer.name}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {customer.number}
            {customer.phone ? ` · ${customer.phone}` : ""}
          </span>
        </div>
      ),
    },
    {
      key: "category",
      header: "Type",
      hideBelow: "md",
      cell: (customer) => (
        <span className="text-sm text-muted-foreground">
          {CUSTOMER_CATEGORY_LABELS[customer.category as CustomerCategory] ?? customer.category}
        </span>
      ),
    },
    {
      key: "sales",
      header: "Sales",
      align: "right",
      hideBelow: "lg",
      cell: (customer) => (
        <span className="tabular text-sm text-muted-foreground">{formatNumber(customer.sales)}</span>
      ),
    },
    {
      key: "limit",
      header: "Credit limit",
      align: "right",
      hideBelow: "sm",
      cell: (customer) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatMoney(customer.creditLimit)}
        </span>
      ),
    },
    {
      key: "balance",
      header: "Outstanding",
      align: "right",
      cell: (customer) => {
        const balance = toNumber(customer.balance);
        const limit = toNumber(customer.creditLimit);
        return (
          <span
            className={cn(
              "tabular text-sm",
              balance > limit && limit > 0
                ? "font-semibold text-destructive"
                : balance > 0
                  ? "font-medium text-foreground"
                  : "text-muted-foreground",
            )}
          >
            {formatMoney(balance)}
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (customer) => (
        <StatusBadge
          status={customer.isActive ? "ACTIVE" : "INACTIVE"}
          label={customer.isActive ? "Active" : "Inactive"}
        />
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (customer) => (
        <Link
          href={`/customers/${customer.id}`}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          View
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || category || status);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers"
        description="Walk-in buyers, regulars and corporate accounts, with credit balances."
        actions={
          canWrite ? (
            <Button size="sm" render={<Link href="/customers/new" />}>
              <Plus className="size-4" aria-hidden />
              New customer
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Customers"
          value={formatNumber(allCount)}
          hint={`${formatNumber(activeCount)} active`}
          icon={Users}
        />
        <StatCard
          label="With credit balance"
          value={formatNumber(withBalance)}
          hint="Accounts that owe the pharmacy"
          icon={UserRound}
          tone={withBalance > 0 ? "info" : "success"}
        />
        <StatCard
          label="Outstanding credit"
          value={formatMoney(outstanding)}
          hint="Total unpaid customer balances"
          icon={CreditCard}
          tone={outstanding > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Over limit"
          value={formatNumber(overLimitCount)}
          hint="Accounts above their credit limit"
          icon={AlertTriangle}
          tone={overLimitCount > 0 ? "danger" : "success"}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(customer) => customer.id}
        emptyTitle={hasFilters ? "No customers match your filters" : "No customers yet"}
        emptyDescription={
          hasFilters
            ? "Try a different search term, account type or status."
            : canWrite
              ? "Add your first customer to sell on credit and keep an account ledger."
              : "A cashier, pharmacist or manager can add customers."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/customers" />}>
              Clear filters
            </Button>
          ) : canWrite ? (
            <Button size="sm" render={<Link href="/customers/new" />}>
              <Plus className="size-4" aria-hidden />
              Add customer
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
                  placeholder="Search name, number, phone or email…"
                  className="h-9 pl-8"
                  aria-label="Search customers"
                />
              </div>
              <NativeSelect
                name="category"
                defaultValue={category}
                className="sm:w-44"
                aria-label="Filter by account type"
              >
                <option value="">All account types</option>
                {CUSTOMER_CATEGORIES.map((entry) => (
                  <option key={entry} value={entry}>
                    {CUSTOMER_CATEGORY_LABELS[entry]}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                name="status"
                defaultValue={status}
                className="sm:w-36"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/customers" />}>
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
              basePath="/customers"
              searchParams={filters}
            />
          ) : null
        }
      />
    </div>
  );
}

export default function CustomersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
      <CustomersContent searchParams={searchParams} />
    </Suspense>
  );
}
