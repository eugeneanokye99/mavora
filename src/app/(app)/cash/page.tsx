import { Suspense } from "react";
import Link from "next/link";
import { Banknote, CalendarClock, LockOpen, Plus, Search, Vault } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatMoney, formatNumber, toNumber } from "@/lib/format";
import { cashBreakdown } from "@/lib/services/finance";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type SessionRow = {
  id: string;
  registerName: string;
  status: string;
  openedAt: Date;
  closedAt: Date | null;
  openingFloat: string;
  expectedCash: string | null;
  countedCash: string | null;
  variance: string | null;
  openedBy: string;
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function CashSessionsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("cash:manage");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const status = first(filters.status) === "OPEN" || first(filters.status) === "CLOSED" ? first(filters.status) : "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(status ? { status: status as "OPEN" | "CLOSED" } : {}),
    ...(q ? { register: { name: { contains: q, mode: "insensitive" as const } } } : {}),
  };

  const [sessions, total, openCount] = await Promise.all([
    prisma.cashSession.findMany({
      where,
      orderBy: { openedAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        status: true,
        openedAt: true,
        closedAt: true,
        openingFloat: true,
        expectedCash: true,
        countedCash: true,
        variance: true,
        openedById: true,
        register: { select: { name: true } },
      },
    }),
    prisma.cashSession.count({ where }),
    prisma.cashSession.count({ where: { status: "OPEN" } }),
  ]);

  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(sessions.map((session) => session.openedById))] } },
    select: { id: true, name: true },
  });
  const userNameById = new Map(users.map((user) => [user.id, user.name]));

  const openSessions = sessions.filter((session) => session.status === "OPEN");
  const breakdowns = await Promise.all(
    openSessions.map((session) => cashBreakdown(session.openedAt, session.openingFloat)),
  );
  const expectedOpenTotal = breakdowns.reduce((sum, breakdown) => sum + breakdown.expectedPesewas, 0) / 100;

  const rows: SessionRow[] = sessions.map((session) => ({
    id: session.id,
    registerName: session.register.name,
    status: session.status,
    openedAt: session.openedAt,
    closedAt: session.closedAt,
    openingFloat: session.openingFloat.toString(),
    expectedCash: session.expectedCash?.toString() ?? null,
    countedCash: session.countedCash?.toString() ?? null,
    variance: session.variance?.toString() ?? null,
    openedBy: userNameById.get(session.openedById) ?? "Unknown",
  }));

  const columns: DataColumn<SessionRow>[] = [
    {
      key: "register",
      header: "Register",
      cell: (row) => (
        <div className="min-w-0">
          <Link href={`/cash/${row.id}`} className="block truncate font-medium text-foreground hover:text-primary">
            {row.registerName}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            Opened {formatDateTime(row.openedAt)} by {row.openedBy}
          </span>
        </div>
      ),
    },
    {
      key: "opening",
      header: "Opening float",
      align: "right",
      hideBelow: "sm",
      cell: (row) => <span className="tabular text-sm">{formatMoney(row.openingFloat)}</span>,
    },
    {
      key: "expected",
      header: "Expected / counted",
      align: "right",
      hideBelow: "md",
      cell: (row) =>
        row.expectedCash ? (
          <span className="tabular text-sm">
            {formatMoney(row.expectedCash)} / {formatMoney(row.countedCash)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Open</span>
        ),
    },
    {
      key: "variance",
      header: "Variance",
      align: "right",
      cell: (row) =>
        row.variance ? (
          <span
            className={
              toNumber(row.variance) === 0
                ? "tabular text-sm text-muted-foreground"
                : toNumber(row.variance) > 0
                  ? "tabular text-sm text-success"
                  : "tabular text-sm text-destructive"
            }
          >
            {formatMoney(row.variance)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cash sessions"
        description="Open a drawer, sell, then close it with a counted figure. Variance shows what is missing or over."
        actions={
          <Button size="sm" render={<Link href="/cash/open" />}>
            <Plus className="size-4" aria-hidden />
            Open session
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open sessions"
          value={formatNumber(openCount)}
          hint="Registers currently in use"
          icon={LockOpen}
          tone={openCount > 0 ? "info" : "success"}
        />
        <StatCard
          label="Expected cash (open)"
          value={formatMoney(expectedOpenTotal)}
          hint="Float plus cash in minus cash out/expenses"
          icon={Banknote}
          tone="default"
        />
        <StatCard
          label="Sessions shown"
          value={formatNumber(total)}
          hint="Matching the current filters"
          icon={Vault}
          tone="default"
        />
        <StatCard
          label="Latest close"
          value={
            rows.find((row) => row.closedAt)?.closedAt
              ? formatDateTime(rows.find((row) => row.closedAt)?.closedAt ?? null)
              : "—"
          }
          hint="Most recent closed session in this view"
          icon={CalendarClock}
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
            action="/cash"
            className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <TableToolbar className="min-w-0 flex-1">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search register…"
                  className="h-9 pl-8"
                  aria-label="Search cash sessions"
                />
              </div>
              <NativeSelect name="status" defaultValue={status} className="sm:w-36" aria-label="Filter by status">
                <option value="">All statuses</option>
                <option value="OPEN">Open</option>
                <option value="CLOSED">Closed</option>
              </NativeSelect>
              <Button type="submit" variant="outline" size="sm">
                <Search className="size-4" aria-hidden />
                Filter
              </Button>
              {q || status ? (
                <Button variant="ghost" size="sm" render={<Link href="/cash" />}>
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
              basePath="/cash"
              searchParams={filters}
            />
          ) : null
        }
        emptyTitle="No cash sessions"
        emptyDescription="Open a session when the drawer is counted and ready for the day."
        emptyAction={
          <Button size="sm" render={<Link href="/cash/open" />}>
            <Plus className="size-4" aria-hidden />
            Open session
          </Button>
        }
      />
    </div>
  );
}

export default function CashSessionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
      <CashSessionsContent searchParams={searchParams} />
    </Suspense>
  );
}
