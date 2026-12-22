import { Suspense } from "react";
import Link from "next/link";
import { Plus, Search, Shield, UserRound, UserX } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDateTime } from "@/lib/format";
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

type StaffRow = {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
  isActive: boolean;
  roles: string;
  lastLoginAt: Date | null;
  createdAt: Date;
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function StaffContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("user:read");
  const canManage = userCan(user, "user:manage");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const status = first(filters.status) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { staffNumber: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(status === "active" ? { isActive: true } : status === "inactive" ? { isActive: false } : {}),
  };

  const [users, total, activeCount, inactiveCount] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        jobTitle: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { select: { role: { select: { name: true } } }, orderBy: { role: { name: "asc" } } },
      },
    }),
    prisma.user.count({ where }),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { isActive: false } }),
  ]);

  const rows: StaffRow[] = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    jobTitle: u.jobTitle,
    isActive: u.isActive,
    roles: u.userRoles.map((r) => r.role.name).join(", ") || "—",
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  }));

  const columns: DataColumn<StaffRow>[] = [
    {
      key: "name",
      header: "Staff member",
      cell: (row) => (
        <div>
          <Link href={`/staff/${row.id}`} className="font-medium text-foreground hover:underline">
            {row.name}
          </Link>
          <p className="text-xs text-muted-foreground">{row.email}</p>
        </div>
      ),
    },
    { key: "jobTitle", header: "Job title", cell: (row) => row.jobTitle || <span className="text-muted-foreground">—</span> },
    { key: "roles", header: "Roles", className: "text-muted-foreground", cell: (row) => row.roles },
    { key: "status", header: "Status", cell: (row) => <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} /> },
    { key: "lastLogin", header: "Last login", className: "text-muted-foreground", cell: (row) => (row.lastLoginAt ? formatDateTime(row.lastLoginAt) : "Never") },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff"
        description="Manage staff accounts, roles, and access. Accounts are created by an administrator (no public sign-up)."
        actions={
          canManage ? (
            <Button render={<Link href="/staff/new" />}>
              <Plus className="size-4" aria-hidden />
              New staff account
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active staff" value={String(activeCount)} icon={UserRound} tone="success" />
        <StatCard label="Inactive" value={String(inactiveCount)} icon={UserX} tone={inactiveCount > 0 ? "warning" : "default"} />
        <StatCard label="Roles managed in" value="Roles & permissions" icon={Shield} />
        <StatCard label="Showing" value={String(total)} icon={Search} />
      </div>

      <TableToolbar>
        <form className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input name="q" defaultValue={q} placeholder="Search name, email, phone…" className="pl-8" />
          </div>
          <NativeSelect name="status" defaultValue={status} className="w-full sm:w-44">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </NativeSelect>
          <Button type="submit" variant="outline">Filter</Button>
          {(q || status) ? <Link href="/staff" className={cn(buttonVariants({ variant: "ghost" }))}>Clear</Link> : null}
        </form>
      </TableToolbar>

      <DataTable columns={columns} rows={rows} getRowKey={(r) => r.id} emptyTitle="No staff accounts found" emptyDescription="Try a different search, or create a staff account." />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/staff" searchParams={{ q: q || undefined, status: status || undefined }} />
    </div>
  );
}

export default function StaffPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full rounded-xl" /></div>}>
      <StaffContent searchParams={searchParams} />
    </Suspense>
  );
}
