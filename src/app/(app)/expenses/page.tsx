import { Suspense } from "react";
import Link from "next/link";
import { Banknote, CalendarClock, Plus, Receipt, Search, Wallet } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type ExpenseRow = {
  id: string;
  reference: string;
  categoryName: string;
  amount: string;
  paidAt: Date;
  method: string;
  payee: string | null;
  description: string;
  recordedByName: string;
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function ExpensesContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("expense:read");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const categoryId = (first(filters.categoryId) ?? "").trim();
  const recorded = first(filters.recorded);
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" as const } },
            { description: { contains: q, mode: "insensitive" as const } },
            { payee: { contains: q, mode: "insensitive" as const } },
            { category: { name: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(categoryId ? { categoryId } : {}),
  };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [expenses, total, monthTotal, categories] = await Promise.all([
    prisma.expense.findMany({
      where,
      orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        reference: true,
        amount: true,
        paidAt: true,
        method: true,
        payee: true,
        description: true,
        recordedById: true,
        category: { select: { name: true } },
      },
    }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({
      where: { paidAt: { gte: monthStart } },
      _sum: { amount: true },
    }),
    prisma.expenseCategory.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const recordedByUsers = await prisma.user.findMany({
    where: { id: { in: [...new Set(expenses.map((entry) => entry.recordedById))] } },
    select: { id: true, name: true },
  });

  const userNameById = new Map(recordedByUsers.map((user) => [user.id, user.name]));

  const rows: ExpenseRow[] = expenses.map((expense) => ({
    id: expense.id,
    reference: expense.reference,
    categoryName: expense.category.name,
    amount: expense.amount.toString(),
    paidAt: expense.paidAt,
    method: expense.method,
    payee: expense.payee,
    description: expense.description ?? "",
    recordedByName: userNameById.get(expense.recordedById) ?? "Unknown",
  }));

  const topCategory = categories.length
    ? await prisma.expense.groupBy({
        by: ["categoryId"],
        where: { paidAt: { gte: monthStart } },
        _sum: { amount: true },
        orderBy: { _sum: { amount: "desc" } },
        take: 1,
      })
    : [];

  const topCategoryName =
    topCategory.length > 0
      ? categories.find((category) => category.id === topCategory[0]?.categoryId)?.name ?? "—"
      : "—";

  const columns: DataColumn<ExpenseRow>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate font-mono text-sm font-medium text-foreground">
            {row.reference}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {formatDateTime(row.paidAt)}
          </span>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      hideBelow: "sm",
      cell: (row) => <span className="text-sm">{row.categoryName}</span>,
    },
    {
      key: "description",
      header: "Description",
      hideBelow: "md",
      cell: (row) => <span className="block max-w-xs truncate text-sm">{row.description || "—"}</span>,
    },
    {
      key: "method",
      header: "Method",
      hideBelow: "lg",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">{row.method.toLowerCase().replaceAll("_", " ")}</span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => <span className="tabular text-sm font-medium">{formatMoney(row.amount)}</span>,
    },
    {
      key: "recordedBy",
      header: "Recorded by",
      hideBelow: "xl",
      cell: (row) => <span className="text-xs text-muted-foreground">{row.recordedByName}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses"
        description="Track outgoings so the profit you see in reports is real, not imagined."
        actions={
          <Button size="sm" render={<Link href="/expenses/new" />}>
            <Plus className="size-4" aria-hidden />
            Record expense
          </Button>
        }
      />

      {recorded ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">{recorded}</span>
          <span>was recorded.</span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Spent this month"
          value={formatMoney(monthTotal._sum.amount)}
          hint="All expense records in the current calendar month"
          icon={Wallet}
          tone="warning"
        />
        <StatCard
          label="Top category"
          value={topCategoryName}
          hint="Highest spend this month"
          icon={Receipt}
          tone="info"
        />
        <StatCard
          label="Records shown"
          value={formatNumber(total)}
          hint="Match the current filters"
          icon={CalendarClock}
          tone="default"
        />
        <StatCard
          label="Categories"
          value={formatNumber(categories.length)}
          hint="Available to assign"
          icon={Banknote}
          tone="default"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        toolbar={
          <form
            method="get"
            action="/expenses"
            className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <TableToolbar className="min-w-0 flex-1">
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search reference, payee or description…"
                  className="h-9 pl-8"
                  aria-label="Search expenses"
                />
              </div>
              <NativeSelect
                name="categoryId"
                defaultValue={categoryId}
                className="sm:w-44"
                aria-label="Filter by category"
              >
                <option value="">All categories</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </NativeSelect>
              <Button type="submit" variant="outline" size="sm">
                <Search className="size-4" aria-hidden />
                Filter
              </Button>
              {q || categoryId ? (
                <Button variant="ghost" size="sm" render={<Link href="/expenses" />}>
                  Clear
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
              basePath="/expenses"
              searchParams={filters}
            />
          ) : null
        }
        emptyTitle="No expenses recorded"
        emptyDescription="Record an expense to track what the business is spending."
        emptyAction={
          <Button size="sm" render={<Link href="/expenses/new" />}>
            <Plus className="size-4" aria-hidden />
            Record expense
          </Button>
        }
      />
    </div>
  );
}

export default function ExpensesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
      <ExpensesContent searchParams={searchParams} />
    </Suspense>
  );
}
