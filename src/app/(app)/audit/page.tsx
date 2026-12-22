import { Suspense } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;
type AuditRow = { id: string; createdAt: Date; actorName: string; action: string; entityType: string; entityId: string; summary: string };

const PAGE_SIZE = 30;
function first(value: string | string[] | undefined) { return Array.isArray(value) ? value[0] : value; }

async function AuditContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("audit:read");
  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const entityType = (first(filters.entityType) ?? "").trim();
  const action = (first(filters.action) ?? "").trim();
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { actorName: { contains: q, mode: "insensitive" as const } },
            { summary: { contains: q, mode: "insensitive" as const } },
            { entityType: { contains: q, mode: "insensitive" as const } },
            { action: { contains: q, mode: "insensitive" as const } },
            { entityId: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(entityType ? { entityType } : {}),
    ...(action ? { action: { contains: action, mode: "insensitive" as const } } : {}),
  };

  const [rows, total, entityTypes] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: { id: true, createdAt: true, actorName: true, action: true, entityType: true, entityId: true, summary: true },
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" }, take: 100 }),
  ]);

  const data: AuditRow[] = rows.map((r) => ({ ...r }));
  const columns: DataColumn<AuditRow>[] = [
    { key: "createdAt", header: "Time", className: "whitespace-nowrap text-muted-foreground", cell: (r) => formatDateTime(r.createdAt) },
    { key: "actor", header: "Actor", cell: (r) => <span className="font-medium">{r.actorName}</span> },
    { key: "action", header: "Action", cell: (r) => <span className="font-mono text-xs text-muted-foreground">{r.action}</span> },
    { key: "entity", header: "Entity", cell: (r) => <span className="text-muted-foreground">{r.entityType}</span> },
    { key: "summary", header: "Summary", cell: (r) => <span className="text-foreground">{r.summary}</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Audit trail" description="Immutable record of important actions across the system." />

      <TableToolbar>
        <form className="flex min-w-0 flex-1 flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input name="q" defaultValue={q} placeholder="Search actor, action, summary…" className="pl-8" />
          </div>
          <NativeSelect name="entityType" defaultValue={entityType} className="w-full lg:w-52">
            <option value="">All entity types</option>
            {entityTypes.map((e) => <option key={e.entityType} value={e.entityType}>{e.entityType}</option>)}
          </NativeSelect>
          <Input name="action" defaultValue={action} placeholder="Action contains…" className="w-full lg:w-52" />
          <Button type="submit" variant="outline">Filter</Button>
          {(q || entityType || action) ? <Link href="/audit" className={cn(buttonVariants({ variant: "ghost" }))}>Clear</Link> : null}
        </form>
      </TableToolbar>

      <DataTable columns={columns} rows={data} getRowKey={(r) => r.id} emptyTitle="No audit entries" emptyDescription="Actions like sales, approvals, settings changes, and staff changes will appear here." />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/audit" searchParams={{ q: q || undefined, entityType: entityType || undefined, action: action || undefined }} />
    </div>
  );
}

export default function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <AuditContent searchParams={searchParams} />
    </Suspense>
  );
}
