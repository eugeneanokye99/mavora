import Link from "next/link";
import { Suspense } from "react";

import { AlertTriangle, Boxes, CalendarClock, Download } from "lucide-react";

import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { first } from "@/lib/reports";
import { getStockValuation, getLowStock, getExpiringBatches, getDeadStock } from "@/lib/services/reports";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/app/status-badge";

type SearchParams = Record<string, string | string[] | undefined>;

async function StockReportContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("report:read");
  const canExport = userCan(user, "report:export");

  const filters = await searchParams;
  const expiryDays = Math.max(1, Number(first(filters.expiryDays) ?? "90") || 90);
  const deadDays = Math.max(1, Number(first(filters.deadDays) ?? "60") || 60);

  const [valuation, lowStock, expiring, deadStock] = await Promise.all([
    getStockValuation(),
    getLowStock(),
    getExpiringBatches(expiryDays),
    getDeadStock(deadDays),
  ]);

  const lowCount = lowStock.length;
  const outCount = lowStock.filter((r) => r.onHand <= 0).length;
  const expiringValue = expiring.reduce((sum, r) => sum + r.valueAtRisk, 0);
  const deadValue = deadStock.reduce((sum, r) => sum + r.valueAtCost, 0);

  const valuationColumns: DataColumn<(typeof valuation.rows)[number]>[] = [
    {
      key: "product",
      header: "Product",
      cell: (r) => (
        <div className="min-w-0">
          <a href={`/products/${r.productId}`} className="block truncate font-medium text-foreground hover:text-primary">{r.name}</a>
          <span className="block text-xs text-muted-foreground">{r.sku}</span>
        </div>
      ),
    },
    { key: "onHand", header: "On hand", align: "right", cell: (r) => <span className="tabular text-sm">{formatNumber(r.onHand)} <span className="text-muted-foreground">{r.unit}</span></span> },
    { key: "cost", header: "Value at cost", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.valueAtCost)}</span> },
    { key: "selling", header: "Selling value", align: "right", hideBelow: "md", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatMoney(r.sellingValue)}</span> },
  ];

  const lowColumns: DataColumn<(typeof lowStock)[number]>[] = [
    {
      key: "product",
      header: "Product",
      cell: (r) => (
        <div className="min-w-0">
          <a href={`/products/${r.productId}`} className="block truncate font-medium text-foreground hover:text-primary">{r.name}</a>
          <span className="block text-xs text-muted-foreground">{r.sku}</span>
        </div>
      ),
    },
    { key: "onHand", header: "On hand", align: "right", cell: (r) => <span className="tabular text-sm font-medium text-destructive">{formatNumber(r.onHand)} {r.unit}</span> },
    { key: "reorder", header: "Reorder level", align: "right", hideBelow: "sm", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatNumber(r.reorderLevel)}</span> },
    { key: "deficit", header: "Deficit", align: "right", cell: (r) => <span className="tabular text-sm">{formatNumber(r.deficit)}</span> },
  ];

  const expiryColumns: DataColumn<(typeof expiring)[number]>[] = [
    {
      key: "product",
      header: "Product / batch",
      cell: (r) => (
        <div className="min-w-0">
          <a href={`/products/${r.productId}`} className="block truncate font-medium text-foreground hover:text-primary">{r.productName}</a>
          <span className="block text-xs text-muted-foreground">{r.sku} · Batch {r.batchNumber}</span>
        </div>
      ),
    },
    { key: "expiry", header: "Expiry", cell: (r) => <span className="text-sm">{formatDate(r.expiryDate)}</span> },
    {
      key: "days",
      header: "Days left",
      align: "right",
      cell: (r) => (
        <span className={r.daysLeft <= 0 ? "tabular text-sm font-medium text-destructive" : r.daysLeft <= 30 ? "tabular text-sm font-medium text-warning" : "tabular text-sm text-muted-foreground"}>
          {r.daysLeft <= 0 ? `Expired ${Math.abs(r.daysLeft)}d ago` : `${r.daysLeft}d`}
        </span>
      ),
    },
    { key: "qty", header: "Qty", align: "right", hideBelow: "sm", cell: (r) => <span className="tabular text-sm">{formatNumber(r.availableQty)}</span> },
    { key: "value", header: "Value at risk", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.valueAtRisk)}</span> },
    { key: "status", header: "Status", align: "right", hideBelow: "md", cell: (r) => <StatusBadge status={r.status} /> },
  ];

  const deadColumns: DataColumn<(typeof deadStock)[number]>[] = [
    {
      key: "product",
      header: "Product",
      cell: (r) => (
        <div className="min-w-0">
          <a href={`/products/${r.productId}`} className="block truncate font-medium text-foreground hover:text-primary">{r.name}</a>
          <span className="block text-xs text-muted-foreground">{r.sku}</span>
        </div>
      ),
    },
    { key: "onHand", header: "On hand", align: "right", cell: (r) => <span className="tabular text-sm">{formatNumber(r.onHand)}</span> },
    { key: "value", header: "Value at cost", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.valueAtCost)}</span> },
    { key: "lastSold", header: "Last sold", align: "right", hideBelow: "sm", cell: (r) => <span className="text-sm text-muted-foreground">{r.lastSoldAt ? formatDate(r.lastSoldAt) : "Never"}</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock report"
        description="Current stock value, reorder risk, expiry exposure, and slow-moving items."
        backHref="/reports"
        backLabel="Reports"
        actions={
          canExport ? (
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/api/v1/reports/stock?section=valuation" prefetch={false} />}>
              <Download className="size-4" aria-hidden />
              Export valuation CSV
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Inventory value (cost)" value={formatMoney(valuation.totalCost)} hint={`${formatNumber(valuation.rows.length)} active products`} icon={Boxes} tone="info" />
        <StatCard label="Selling value" value={formatMoney(valuation.totalSelling)} hint="At current batch selling prices" icon={Boxes} tone="success" />
        <StatCard label="Low / out of stock" value={formatNumber(lowCount)} hint={`${formatNumber(outCount)} out of stock`} icon={AlertTriangle} tone={lowCount > 0 ? "warning" : "success"} />
        <StatCard label="Expiry value at risk" value={formatMoney(expiringValue)} hint={`Within ${expiryDays} days · ${formatMoney(deadValue)} dead stock`} icon={CalendarClock} tone={expiringValue > 0 ? "danger" : "success"} />
      </div>

      <div className="rounded-xl border border-border bg-card p-3">
        <form className="grid gap-3 md:grid-cols-[220px_220px_auto] md:items-end">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Expiry window</span>
            <NativeSelect name="expiryDays" defaultValue={String(expiryDays)}>
              <option value="30">Next 30 days</option>
              <option value="60">Next 60 days</option>
              <option value="90">Next 90 days</option>
              <option value="180">Next 180 days</option>
            </NativeSelect>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Dead stock (no sale in)</span>
            <NativeSelect name="deadDays" defaultValue={String(deadDays)}>
              <option value="30">30 days</option>
              <option value="60">60 days</option>
              <option value="90">90 days</option>
              <option value="180">180 days</option>
            </NativeSelect>
          </label>
          <Button type="submit" variant="outline">Apply</Button>
        </form>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 border-b">
          <CardTitle className="text-sm">Low stock / reorder needed</CardTitle>
          {canExport ? <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/api/v1/reports/stock?section=low" prefetch={false} />}>Export CSV</Button> : null}
        </CardHeader>
        <CardContent className="p-0">
          <DataTable columns={lowColumns} rows={lowStock} getRowKey={(r) => r.productId} emptyTitle="No low-stock products" emptyDescription="Products at or below reorder level will appear here." />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 border-b">
          <CardTitle className="text-sm">Expiry risk (next {expiryDays} days, includes expired)</CardTitle>
          {canExport ? <Button variant="ghost" size="sm" nativeButton={false} render={<a href={`/api/v1/reports/stock?section=expiry&days=${expiryDays}`} />}>Export CSV</Button> : null}
        </CardHeader>
        <CardContent className="p-0">
          <DataTable columns={expiryColumns} rows={expiring} getRowKey={(r) => r.batchId} emptyTitle="No expiring batches" emptyDescription="Batches expiring within the selected window will appear here." />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 border-b">
          <CardTitle className="text-sm">Dead stock (no sale in {deadDays} days)</CardTitle>
          {canExport ? <Button variant="ghost" size="sm" nativeButton={false} render={<a href={`/api/v1/reports/stock?section=dead&days=${deadDays}`} />}>Export CSV</Button> : null}
        </CardHeader>
        <CardContent className="p-0">
          <DataTable columns={deadColumns} rows={deadStock} getRowKey={(r) => r.productId} emptyTitle="No dead stock found" emptyDescription="Products with on-hand stock but no recent sales will appear here." />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 border-b">
          <CardTitle className="text-sm">Stock valuation (active, non-expired)</CardTitle>
          {canExport ? <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/api/v1/reports/stock?section=valuation" prefetch={false} />}>Export CSV</Button> : null}
        </CardHeader>
        <CardContent className="p-0">
          <DataTable columns={valuationColumns} rows={valuation.rows.slice(0, 50)} getRowKey={(r) => r.productId} emptyTitle="No stock on hand" emptyDescription="Active products with stock value will appear here." footer={<div className="px-3 py-2 text-xs text-muted-foreground">Showing top 50 by cost value. Export CSV for the full list.</div>} />
        </CardContent>
      </Card>
    </div>
  );
}

export default function StockReportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>}>
      <StockReportContent searchParams={searchParams} />
    </Suspense>
  );
}

