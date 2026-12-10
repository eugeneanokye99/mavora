import { Suspense } from "react";
import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type MovementRow = {
  id: string;
  reference: string;
  type: string;
  quantityIn: unknown;
  quantityOut: unknown;
  balanceAfter: unknown;
  createdAt: Date;
  product: { id: string; name: string; unit: string };
  batch: { batchNumber: string };
  user: { name: string };
};

const PAGE_SIZE = 30;

const MOVEMENT_TONES: Record<string, "success" | "danger" | "info" | "warning" | "neutral"> = {
  RECEIPT: "success",
  RETURN_IN: "success",
  TRANSFER_IN: "success",
  SALE: "info",
  DISPENSING: "info",
  ADJUSTMENT: "warning",
  COUNT_VARIANCE: "warning",
  RETURN_OUT: "warning",
  TRANSFER_OUT: "danger",
  EXPIRY_WRITE_OFF: "danger",
  DAMAGE: "danger",
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function MovementsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("inventory:movement:read");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const type = first(filters.type) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" as const } },
            { product: { name: { contains: q, mode: "insensitive" as const } } },
            { batch: { batchNumber: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(type ? { type: type as never } : {}),
  };

  const [movements, total] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        reference: true,
        type: true,
        quantityIn: true,
        quantityOut: true,
        balanceAfter: true,
        createdAt: true,
        product: { select: { id: true, name: true, unit: true } },
        batch: { select: { batchNumber: true } },
        user: { select: { name: true } },
      },
    }),
    prisma.stockMovement.count({ where }),
  ]);

  const columns: DataColumn<MovementRow>[] = [
    {
      key: "date",
      header: "When",
      cell: (movement) => (
        <div>
          <span className="block text-sm">{formatDateTime(movement.createdAt)}</span>
          <span className="block font-mono text-[0.7rem] text-muted-foreground">{movement.reference}</span>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      cell: (movement) => (
        <StatusBadge
          status={movement.type}
          label={movement.type.toLowerCase().replaceAll("_", " ")}
          tone={MOVEMENT_TONES[movement.type] ?? "neutral"}
        />
      ),
    },
    {
      key: "product",
      header: "Product",
      cell: (movement) => (
        <div className="min-w-0">
          <Link href={`/products/${movement.product.id}`} className="block truncate text-sm font-medium text-foreground hover:text-primary">
            {movement.product.name}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">{movement.batch.batchNumber}</span>
        </div>
      ),
    },
    {
      key: "in",
      header: "In",
      align: "right",
      cell: (movement) =>
        toNumber(movement.quantityIn) > 0 ? (
          <span className="tabular text-sm font-medium text-success">
            +{formatQuantity(movement.quantityIn)}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "out",
      header: "Out",
      align: "right",
      cell: (movement) =>
        toNumber(movement.quantityOut) > 0 ? (
          <span className="tabular text-sm font-medium text-destructive">
            −{formatQuantity(movement.quantityOut)}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "balance",
      header: "Balance",
      align: "right",
      hideBelow: "sm",
      cell: (movement) => (
        <span className="tabular text-sm text-muted-foreground">{formatQuantity(movement.balanceAfter)}</span>
      ),
    },
    {
      key: "user",
      header: "Recorded by",
      align: "right",
      hideBelow: "lg",
      cell: (movement) => <span className="text-xs text-muted-foreground">{movement.user.name}</span>,
    },
  ];

  const hasFilters = Boolean(q || type);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock movements"
        description="The permanent ledger of every quantity that entered or left stock."
        backHref="/inventory"
        backLabel="Inventory"
      />

      <DataTable
        columns={columns}
        rows={movements as MovementRow[]}
        getRowKey={(movement) => movement.id}
        emptyTitle={hasFilters ? "No movements match your filters" : "No movements yet"}
        emptyDescription={hasFilters ? "Try a different reference, product or movement type." : "Receiving or selling stock creates the first entries."}
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/inventory/movements" />}>Clear filters</Button>
          ) : undefined
        }
        toolbar={
          <form method="get" className="w-full">
            <TableToolbar>
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input name="q" defaultValue={q} placeholder="Reference, product or batch…" className="h-9 pl-8" aria-label="Search movements" />
              </div>
              <NativeSelect name="type" defaultValue={type} className="sm:w-44" aria-label="Movement type">
                <option value="">All movement types</option>
                <option value="RECEIPT">Receipt</option>
                <option value="SALE">Sale</option>
                <option value="DISPENSING">Dispensing</option>
                <option value="ADJUSTMENT">Adjustment</option>
                <option value="RETURN_IN">Return in</option>
                <option value="RETURN_OUT">Return out</option>
                <option value="TRANSFER_IN">Transfer in</option>
                <option value="TRANSFER_OUT">Transfer out</option>
                <option value="COUNT_VARIANCE">Count variance</option>
                <option value="EXPIRY_WRITE_OFF">Expiry write-off</option>
                <option value="DAMAGE">Damage</option>
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/inventory/movements" />}>Reset</Button>
              ) : null}
            </TableToolbar>
          </form>
        }
        footer={total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/inventory/movements" searchParams={filters} /> : null}
      />
    </div>
  );
}

export default function MovementsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <MovementsContent searchParams={searchParams} />
    </Suspense>
  );
}
