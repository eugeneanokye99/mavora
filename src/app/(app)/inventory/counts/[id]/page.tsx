import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Info,
  PackageSearch,
  Scale,
  XCircle,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatDateTime, formatMoney, formatNumber, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { approveStockCountAction, cancelStockCountAction } from "../../actions";
import { CountSheet, type CountSheetRow } from "./count-sheet";

type SearchParams = Record<string, string | string[] | undefined>;

type DisplayRow = CountSheetRow & {
  variance: number | null;
  unitCost: number;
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

async function CountDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePagePermission("inventory:count");
  const canCount = userCan(user, "inventory:count");
  const canApprove = userCan(user, "inventory:count:approve");

  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";
  const saved = first(query.saved) === "1";
  const submitted = first(query.submitted) === "1";
  const approved = first(query.approved) === "1";
  const cancelled = first(query.cancelled) === "1";

  const count = await prisma.stockCount.findUnique({
    where: { id },
    select: {
      id: true,
      reference: true,
      status: true,
      locationId: true,
      notes: true,
      createdAt: true,
      submittedAt: true,
      approvedAt: true,
      startedById: true,
      approvedById: true,
      items: {
        orderBy: [{ product: { name: "asc" } }, { batch: { expiryDate: "asc" } }],
        select: {
          id: true,
          expectedQty: true,
          countedQty: true,
          variance: true,
          product: { select: { name: true, unit: true } },
          batch: { select: { batchNumber: true, expiryDate: true, status: true, unitCost: true } },
        },
      },
    },
  });

  if (!count) notFound();

  const [location, users] = await Promise.all([
    prisma.stockLocation.findUnique({
      where: { id: count.locationId },
      select: { name: true },
    }),
    prisma.user.findMany({
      where: {
        id: { in: [count.startedById, count.approvedById].filter((value): value is string => Boolean(value)) },
      },
      select: { id: true, name: true },
    }),
  ]);

  const userNames = new Map(users.map((entry) => [entry.id, entry.name]));
  const locationName = location?.name ?? "Unknown location";

  const rows: DisplayRow[] = count.items.map((item) => ({
    itemId: item.id,
    productName: item.product.name,
    unit: item.product.unit,
    batchNumber: item.batch.batchNumber,
    expiry: formatDate(item.batch.expiryDate),
    expected: toNumber(item.expectedQty),
    counted: item.countedQty === null ? null : toNumber(item.countedQty),
    variance: item.variance === null ? null : toNumber(item.variance),
    unitCost: toNumber(item.batch.unitCost),
  }));

  const countedLines = rows.filter((row) => row.counted !== null).length;
  const varianceRows = rows.filter((row) => row.variance !== null && Math.abs(row.variance) >= 0.0005);
  const netVariance = varianceRows.reduce((sum, row) => sum + (row.variance ?? 0), 0);
  const shortageValue = varianceRows.reduce(
    (sum, row) => sum + Math.min(0, row.variance ?? 0) * row.unitCost,
    0,
  );

  const readOnlyColumns: DataColumn<DisplayRow>[] = [
    {
      key: "product",
      header: "Product",
      cell: (row) => (
        <div className="min-w-0">
          <span className="block truncate text-sm font-medium">{row.productName}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {row.batchNumber} · exp {row.expiry}
          </span>
        </div>
      ),
    },
    {
      key: "expected",
      header: "Expected",
      align: "right",
      hideBelow: "sm",
      cell: (row) => (
        <span className="tabular text-sm text-muted-foreground">{formatQuantity(row.expected)}</span>
      ),
    },
    {
      key: "counted",
      header: "Counted",
      align: "right",
      cell: (row) => (
        <span className="tabular text-sm">
          {row.counted === null ? "—" : formatQuantity(row.counted)}
        </span>
      ),
    },
    {
      key: "variance",
      header: "Variance",
      align: "right",
      cell: (row) => {
        if (row.variance === null) return <span className="text-sm text-muted-foreground">—</span>;
        return (
          <span
            className={cn(
              "tabular text-sm font-medium",
              row.variance < 0
                ? "text-destructive"
                : row.variance > 0
                  ? "text-success"
                  : "text-muted-foreground",
            )}
          >
            {row.variance > 0 ? "+" : ""}
            {formatQuantity(row.variance)}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={count.reference}
        description={`${locationName} · started ${formatDateTime(count.createdAt)}`}
        backHref="/inventory/counts"
        backLabel="Stock counts"
        actions={
          <>
            {count.status === "SUBMITTED" && canApprove ? (
              <ConfirmAction
                action={approveStockCountAction}
                fields={{ id: count.id }}
                trigger={
                  <>
                    <ClipboardCheck className="size-4" aria-hidden />
                    Approve count
                  </>
                }
                triggerVariant="default"
                triggerSize="sm"
                title="Approve this stock count?"
                description="Variance movements will be posted and batch quantities corrected to the counted values. This cannot be undone."
                confirmLabel="Approve and post variances"
                destructive={false}
              />
            ) : (
              <StatusBadge status={count.status} />
            )}
            {["DRAFT", "SUBMITTED"].includes(count.status) && canCount ? (
              <ConfirmAction
                action={cancelStockCountAction}
                fields={{ id: count.id }}
                trigger="Cancel count"
                triggerVariant="outline"
                triggerSize="sm"
                title="Cancel this stock count?"
                description="The count sheet is kept for the audit trail but can no longer be edited or approved. No stock is changed."
                confirmLabel="Cancel count"
              />
            ) : null}
          </>
        }
      />

      {created ? (
        <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Count started. The sheet snapshotted {formatNumber(rows.length)} active batch
            {rows.length === 1 ? "" : "es"}. Enter the quantities you find.
          </p>
        </div>
      ) : null}
      {saved ? (
        <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Draft saved. Stock has not changed.</p>
        </div>
      ) : null}
      {submitted ? (
        <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
          <ClipboardCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Count submitted for approval. A manager or owner can now review and post variances.</p>
        </div>
      ) : null}
      {approved ? (
        <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Count approved. Variance movements were posted and batch quantities corrected.</p>
        </div>
      ) : null}
      {cancelled ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Count cancelled. No stock was changed.</p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Batches on sheet"
          value={formatNumber(rows.length)}
          hint={`${formatNumber(countedLines)} counted`}
          icon={ClipboardList}
          tone="default"
        />
        <StatCard
          label="Variance lines"
          value={formatNumber(varianceRows.length)}
          hint="Lines that differ from expected"
          icon={PackageSearch}
          tone={varianceRows.length > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Net variance"
          value={`${netVariance > 0 ? "+" : ""}${formatQuantity(netVariance)}`}
          hint="Counted minus expected"
          icon={Scale}
          tone={netVariance < 0 ? "danger" : netVariance > 0 ? "info" : "default"}
        />
        <StatCard
          label="Shortage value"
          value={formatMoney(Math.abs(shortageValue))}
          hint="Shortfalls at batch cost"
          icon={PackageSearch}
          tone={shortageValue < 0 ? "danger" : "default"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {count.status === "DRAFT" && canCount ? (
            <CountSheet countId={count.id} rows={rows} />
          ) : (
            <Card>
              <CardHeader className="gap-1">
                <CardTitle>Count sheet</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {count.status === "CANCELLED"
                    ? "This count was cancelled and is read-only."
                    : "Submitted values are read-only while the count is reviewed."}
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <DataTable
                  columns={readOnlyColumns}
                  rows={rows}
                  getRowKey={(row) => row.itemId}
                  emptyTitle="No batches on this sheet"
                  className="rounded-none border-0"
                />
              </CardContent>
            </Card>
          )}

          {count.status === "APPROVED" ? (
            <Card>
              <CardHeader>
                <CardTitle>Posted variances</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-muted-foreground">
                <p>
                  {formatNumber(varianceRows.length)} variance movement
                  {varianceRows.length === 1 ? "" : "s"} were written to the immutable stock movement
                  ledger.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  render={
                    <Link href={`/inventory/movements?q=${encodeURIComponent(count.reference)}`} />
                  }
                >
                  View movements
                  <ArrowRight className="size-4" aria-hidden />
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Count details</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border py-1">
              <Detail label="Status">
                <StatusBadge status={count.status} />
              </Detail>
              <Detail label="Location">{locationName}</Detail>
              <Detail label="Started by">{userNames.get(count.startedById) ?? "—"}</Detail>
              <Detail label="Started">{formatDateTime(count.createdAt)}</Detail>
              {count.submittedAt ? (
                <Detail label="Submitted">{formatDateTime(count.submittedAt)}</Detail>
              ) : null}
              {count.approvedById ? (
                <Detail label="Approved by">{userNames.get(count.approvedById) ?? "—"}</Detail>
              ) : null}
              {count.approvedAt ? (
                <Detail label="Approved">{formatDateTime(count.approvedAt)}</Detail>
              ) : null}
              {count.notes ? <Detail label="Notes">{count.notes}</Detail> : null}
            </CardContent>
          </Card>

          {count.status === "SUBMITTED" && canApprove ? (
            <Card>
              <CardHeader className="gap-1">
                <CardTitle>Review</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Check the variances above before posting. Approval cannot be reversed.
                </p>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                <p>
                  Approving posts {formatNumber(varianceRows.length)} variance line
                  {varianceRows.length === 1 ? "" : "s"} and corrects every counted batch.
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function CountDetailPage({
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
      <CountDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
