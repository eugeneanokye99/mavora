import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, PackageMinus, Store, XCircle } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDate, formatDateTime, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cancelSupplierReturnAction, completeSupplierReturnAction } from "../actions";

type SearchParams = Record<string, string | string[] | undefined>;

type LineRow = {
  id: string;
  productName: string;
  sku: string;
  unit: string;
  batchNumber: string;
  expiryDate: Date;
  locationName: string;
  quantity: number;
  unitCost: number;
  availableQty: number;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function SupplierReturnDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requirePagePermission("supplier_return:write");

  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const completed = first(query.completed);
  const cancelled = first(query.cancelled);

  const supplierReturn = await prisma.supplierReturn.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      status: true,
      reason: true,
      total: true,
      createdAt: true,
      createdById: true,
      supplier: { select: { id: true, name: true, code: true } },
      items: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          quantity: true,
          unitCost: true,
          batch: {
            select: {
              batchNumber: true,
              expiryDate: true,
              availableQty: true,
              product: { select: { name: true, sku: true, unit: true } },
              location: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  if (!supplierReturn) notFound();

  const creator = await prisma.user.findUnique({
    where: { id: supplierReturn.createdById },
    select: { name: true },
  });

  const rows: LineRow[] = supplierReturn.items.map((item) => ({
    id: item.id,
    productName: item.batch.product.name,
    sku: item.batch.product.sku,
    unit: item.batch.product.unit,
    batchNumber: item.batch.batchNumber,
    expiryDate: item.batch.expiryDate,
    locationName: item.batch.location.name,
    quantity: toNumber(item.quantity),
    unitCost: toNumber(item.unitCost),
    availableQty: toNumber(item.batch.availableQty),
  }));

  const totalQuantity = rows.reduce((sum, row) => sum + row.quantity, 0);
  const impact = rows.reduce(
    (sum, row) => sum + Math.round(row.quantity * row.unitCost * 100) / 100,
    0,
  );

  const columns: DataColumn<LineRow>[] = [
    {
      key: "product",
      header: "Product",
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-foreground">{row.productName}</p>
          <p className="text-xs text-muted-foreground">
            {row.sku} · {row.locationName}
          </p>
        </div>
      ),
    },
    {
      key: "batch",
      header: "Batch",
      hideBelow: "sm",
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-mono text-xs text-foreground">{row.batchNumber}</p>
          <p className="text-xs text-muted-foreground">Expires {formatDate(row.expiryDate)}</p>
        </div>
      ),
    },
    {
      key: "quantity",
      header: "Qty",
      align: "right",
      cell: (row) => (
        <span className="tabular text-sm">
          {formatQuantity(row.quantity)} {row.unit}
        </span>
      ),
    },
    {
      key: "unitCost",
      header: "Unit cost",
      align: "right",
      hideBelow: "md",
      cell: (row) => <span className="tabular text-sm">{formatMoney(row.unitCost)}</span>,
    },
    {
      key: "total",
      header: "Line total",
      align: "right",
      cell: (row) => (
        <span className="tabular text-sm font-medium">
          {formatMoney(Math.round(row.quantity * row.unitCost * 100) / 100)}
        </span>
      ),
    },
    {
      key: "available",
      header: "On hand now",
      align: "right",
      hideBelow: "lg",
      cell: (row) => (
        <span
          className={
            supplierReturn.status === "DRAFT" && row.availableQty < row.quantity
              ? "tabular text-xs text-destructive"
              : "tabular text-xs text-muted-foreground"
          }
        >
          {formatQuantity(row.availableQty)} {row.unit}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Supplier return ${supplierReturn.number}`}
        description={`${supplierReturn.supplier.name} · drafted ${formatDateTime(supplierReturn.createdAt)}`}
        backHref="/supplier-returns"
        backLabel="Supplier returns"
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href={`/suppliers/${supplierReturn.supplier.id}`} />}>
              <Store className="size-4" aria-hidden />
              Supplier
            </Button>
            {supplierReturn.status === "DRAFT" ? (
              <>
                <ConfirmAction
                  action={completeSupplierReturnAction}
                  fields={{ id: supplierReturn.id }}
                  trigger="Complete return"
                  triggerVariant="default"
                  triggerSize="sm"
                  title={`Complete ${supplierReturn.number}?`}
                  description={`This removes ${formatQuantity(totalQuantity)} units from shelf stock and cannot be undone.`}
                  confirmLabel="Complete return"
                  destructive={false}
                />
                <ConfirmAction
                  action={cancelSupplierReturnAction}
                  fields={{ id: supplierReturn.id }}
                  trigger="Cancel draft"
                  triggerVariant="outline"
                  triggerSize="sm"
                  title={`Cancel ${supplierReturn.number}?`}
                  description="The draft is kept for the audit trail but no stock will move."
                  confirmLabel="Cancel draft"
                />
              </>
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
          <span className="font-medium">Draft saved.</span>
          <span>Review the lines, then complete the return when the goods physically leave.</span>
        </div>
      ) : null}

      {completed ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle2 className="size-4" aria-hidden />
          <span>
            {completed} completed. Stock was reduced and a RETURN_OUT movement was written for every
            batch.
          </span>
        </div>
      ) : null}

      {cancelled ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <XCircle className="size-4" aria-hidden />
          <span>{cancelled} was cancelled. No stock moved.</span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Status"
          value={supplierReturn.status.charAt(0) + supplierReturn.status.slice(1).toLowerCase()}
          hint={
            supplierReturn.status === "DRAFT"
              ? "Stock has not moved yet"
              : supplierReturn.status === "COMPLETED"
                ? "Stock movements posted"
                : "No stock movement"
          }
          icon={PackageMinus}
          tone={
            supplierReturn.status === "DRAFT"
              ? "warning"
              : supplierReturn.status === "COMPLETED"
                ? "success"
                : "default"
          }
        />
        <StatCard
          label="Batches"
          value={String(rows.length)}
          hint={`${formatQuantity(totalQuantity)} units total`}
          icon={PackageMinus}
          tone="info"
        />
        <StatCard
          label="Cost value"
          value={formatMoney(supplierReturn.total)}
          hint="At the batch cost on record"
          icon={PackageMinus}
          tone="default"
        />
        <StatCard
          label="Drafted by"
          value={creator?.name ?? "Unknown"}
          hint={formatDateTime(supplierReturn.createdAt)}
          icon={Store}
          tone="default"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        emptyTitle="No lines on this return"
        emptyDescription="This supplier return has no batches attached."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Return details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Supplier</span>
              <Link
                href={`/suppliers/${supplierReturn.supplier.id}`}
                className="text-right text-foreground hover:text-primary"
              >
                {supplierReturn.supplier.name} ({supplierReturn.supplier.code})
              </Link>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Reason</span>
              <span className="max-w-[60%] text-right">{supplierReturn.reason}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Drafted</span>
              <span className="text-right">{formatDateTime(supplierReturn.createdAt)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Status</span>
              <StatusBadge status={supplierReturn.status} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>What happens next</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            {supplierReturn.status === "DRAFT" ? (
              <>
                <p>
                  Completing this return reduces each batch by the quantity shown, writes an
                  immutable RETURN_OUT movement and revalues the product. Any batch that reaches
                  zero is marked depleted.
                </p>
                <p>
                  Cost value at stake: <span className="font-medium text-foreground">{formatMoney(impact)}</span>.
                </p>
                <p>
                  If stock has already changed since the draft was saved, completion stops and asks
                  you to review the lines.
                </p>
              </>
            ) : supplierReturn.status === "COMPLETED" ? (
              <>
                <p>
                  The return is complete. You can trace each line in the stock movement history and
                  reconcile the corresponding supplier invoice manually.
                </p>
                <Button variant="outline" size="sm" render={<Link href="/inventory/movements" />}>
                  Stock movements
                </Button>
              </>
            ) : (
              <p>
                This draft was cancelled before stock moved. Create a new return if the goods still
                need to go back.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function SupplierReturnDetailPage({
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
      <SupplierReturnDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
