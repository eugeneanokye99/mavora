import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  History,
  PackageX,
  Scale,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDateTime, formatMoney, formatNumber, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { approveStockAdjustmentAction } from "../../actions";
import { AdjustmentRejectForm } from "./adjustment-decision";

type SearchParams = Record<string, string | string[] | undefined>;

type LineRow = {
  id: string;
  productName: string;
  unit: string;
  batchNumber: string;
  expiryDate: Date;
  location: string;
  currentQty: number;
  adjustedQty: number;
  delta: number;
  unitCost: number;
  batchStatus: string;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-right text-sm text-foreground">{children}</span>
    </div>
  );
}

async function AdjustmentDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePagePermission("inventory:adjust");
  const canApprove = userCan(user, "inventory:adjust:approve");

  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const approved = first(query.approved) === "1";
  const rejected = Boolean(first(query.rejected));

  const adjustment = await prisma.stockAdjustment.findUnique({
    where: { id },
    include: {
      requestedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      items: {
        orderBy: { product: { name: "asc" } },
        include: {
          product: { select: { name: true, unit: true } },
          batch: {
            select: {
              batchNumber: true,
              expiryDate: true,
              status: true,
              unitCost: true,
              location: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  if (!adjustment) notFound();

  const rows: LineRow[] = adjustment.items.map((item) => ({
    id: item.id,
    productName: item.product.name,
    unit: item.product.unit,
    batchNumber: item.batch.batchNumber,
    expiryDate: item.batch.expiryDate,
    location: item.batch.location.name,
    currentQty: toNumber(item.currentQty),
    adjustedQty: toNumber(item.adjustedQty),
    delta: toNumber(item.delta),
    unitCost: toNumber(item.batch.unitCost),
    batchStatus: item.batch.status,
  }));

  const netDelta = rows.reduce((sum, row) => sum + row.delta, 0);
  const writtenOff = rows.reduce((sum, row) => sum + Math.min(0, row.delta), 0);
  const added = rows.reduce((sum, row) => sum + Math.max(0, row.delta), 0);
  const writeOffValue = rows.reduce(
    (sum, row) => sum + Math.abs(Math.min(0, row.delta)) * row.unitCost,
    0,
  );

  const columns: DataColumn<LineRow>[] = [
    {
      key: "product",
      header: "Product",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate text-sm font-medium">{row.productName}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {row.location} · {row.batchStatus.toLowerCase()}
          </span>
        </div>
      ),
    },
    {
      key: "batch",
      header: "Batch / expiry",
      hideBelow: "md",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate font-mono text-xs">{row.batchNumber}</span>
          <span className="block truncate text-xs text-muted-foreground">
            exp {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Accra" }).format(row.expiryDate)}
          </span>
        </div>
      ),
    },
    {
      key: "current",
      header: "On hand",
      align: "right",
      hideBelow: "sm",
      cell: (row) => (
        <span className="tabular text-sm text-muted-foreground">
          {formatQuantity(row.currentQty)} {row.unit}
        </span>
      ),
    },
    {
      key: "adjusted",
      header: "Counted",
      align: "right",
      cell: (row) => (
        <span className="tabular text-sm">
          {formatQuantity(row.adjustedQty)} {row.unit}
        </span>
      ),
    },
    {
      key: "delta",
      header: "Change",
      align: "right",
      cell: (row) => (
        <span
          className={cn(
            "tabular text-sm font-medium",
            row.delta < 0 ? "text-destructive" : row.delta > 0 ? "text-success" : "text-muted-foreground",
          )}
        >
          {row.delta > 0 ? "+" : ""}
          {formatQuantity(row.delta)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={adjustment.reference}
        description={`${adjustment.reason} · raised ${formatDateTime(adjustment.createdAt)}`}
        backHref="/inventory/adjustments"
        backLabel="Adjustments"
        actions={
          adjustment.status === "PENDING" && canApprove ? (
            <ConfirmAction
              action={approveStockAdjustmentAction}
              fields={{ id: adjustment.id }}
              trigger={
                <>
                  <ThumbsUp className="size-4" aria-hidden />
                  Approve
                </>
              }
              triggerVariant="default"
              triggerSize="sm"
              title="Apply this adjustment to stock?"
              description="The batch quantities and the movement ledger will be updated immediately. This cannot be undone."
              confirmLabel="Approve and apply"
              destructive={false}
            />
          ) : (
            <StatusBadge status={adjustment.status} />
          )
        }
      />

      {created ? (
        <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
          <History className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Adjustment submitted for approval. Stock has not changed yet. A manager or owner can
            approve it.
          </p>
        </div>
      ) : null}
      {approved ? (
        <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Adjustment approved. Batch quantities and the movement ledger were updated.</p>
        </div>
      ) : null}
      {rejected ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          <ThumbsDown className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Adjustment rejected. No stock was changed.</p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Batches"
          value={formatNumber(rows.length)}
          hint={adjustment.reason}
          icon={ClipboardList}
        />
        <StatCard
          label="Written off"
          value={formatQuantity(Math.abs(writtenOff))}
          hint="Units removed from stock"
          icon={PackageX}
          tone={writtenOff < 0 ? "warning" : "default"}
        />
        <StatCard
          label="Added / corrected"
          value={`${added > 0 ? "+" : ""}${formatQuantity(added)}`}
          hint="Units added back"
          icon={Scale}
          tone={added > 0 ? "info" : "default"}
        />
        <StatCard
          label="Write-off value"
          value={formatMoney(writeOffValue)}
          hint="At batch cost"
          icon={PackageX}
          tone={writeOffValue > 0 ? "danger" : "default"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader className="gap-1">
            <CardTitle>Adjustment lines</CardTitle>
            <p className="text-xs text-muted-foreground">
              Net change {netDelta > 0 ? "+" : ""}
              {formatQuantity(netDelta)} units across {formatNumber(rows.length)} batch
              {rows.length === 1 ? "" : "es"}.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              rows={rows}
              getRowKey={(row) => row.id}
              emptyTitle="No lines"
              className="rounded-none border-0"
            />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Request</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border py-1">
              <Detail label="Status">
                <StatusBadge status={adjustment.status} />
              </Detail>
              <Detail label="Reason">{adjustment.reason}</Detail>
              <Detail label="Raised by">{adjustment.requestedBy.name}</Detail>
              <Detail label="Raised">{formatDateTime(adjustment.createdAt)}</Detail>
              {adjustment.approvedBy ? (
                <Detail label="Decided by">{adjustment.approvedBy.name}</Detail>
              ) : null}
              {adjustment.decidedAt ? (
                <Detail label="Decided">{formatDateTime(adjustment.decidedAt)}</Detail>
              ) : null}
              {adjustment.notes ? <Detail label="Notes">{adjustment.notes}</Detail> : null}
            </CardContent>
          </Card>

          {adjustment.status === "PENDING" && canApprove ? (
            <Card>
              <CardHeader className="gap-1">
                <CardTitle>Review decision</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Only approve after checking the physical stock and the reason.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <AdjustmentRejectForm adjustmentId={adjustment.id} />
              </CardContent>
            </Card>
          ) : null}

          {adjustment.status === "APPROVED" ? (
            <Card>
              <CardHeader>
                <CardTitle>Movements</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-muted-foreground">
                <p>The applied lines were written to the immutable stock movement ledger.</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  render={
                    <Link
                      href={`/inventory/movements?q=${encodeURIComponent(adjustment.reference)}`}
                    />
                  }
                >
                  View movements
                  <ArrowRight className="size-4" aria-hidden />
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function AdjustmentDetailPage({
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
      <AdjustmentDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
