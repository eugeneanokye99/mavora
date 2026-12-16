import { Suspense } from "react";
import Link from "next/link";
import { Banknote, CalendarRange, Download, ReceiptText, TrendingUp, Users } from "lucide-react";

import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { first, resolveRange, dateParam, pct } from "@/lib/reports";
import { getSalesSummary, getSalesByDay, getTopProducts, getCashierPerformance, getPaymentBreakdown } from "@/lib/services/reports";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type SearchParams = Record<string, string | string[] | undefined>;

function rangeHref(base: string, params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) sp.set(k, v);
  }
  const q = sp.toString();
  return q ? `${base}?${q}` : base;
}

async function SalesReportContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("report:read");
  const canExport = userCan(user, "report:export");

  const filters = await searchParams;
  const resolved = resolveRange(filters);
  const { from, to, range } = resolved;
  const fromValue = first(filters.from) ?? dateParam(from);
  const toValue = first(filters.to) ?? dateParam(to);

  const [summary, byDay, topProducts, cashiers, payments] = await Promise.all([
    getSalesSummary({ from, to }),
    getSalesByDay({ from, to }),
    getTopProducts({ from, to }, 10),
    getCashierPerformance({ from, to }),
    getPaymentBreakdown({ from, to }),
  ]);

  const exportParams = {
    range,
    from: range === "custom" ? fromValue : undefined,
    to: range === "custom" ? toValue : undefined,
  };
  const exportDailyHref = rangeHref("/api/v1/reports/sales", { ...exportParams, section: "daily" });
  const exportProductsHref = rangeHref("/api/v1/reports/sales", { ...exportParams, section: "products" });
  const exportCashiersHref = rangeHref("/api/v1/reports/sales", { ...exportParams, section: "cashiers" });
  const exportPaymentsHref = rangeHref("/api/v1/reports/sales", { ...exportParams, section: "payments" });

  const dayColumns: DataColumn<(typeof byDay)[number]>[] = [
    { key: "day", header: "Date", cell: (r) => <span className="text-sm">{formatDate(r.day)}</span> },
    { key: "count", header: "Transactions", align: "right", cell: (r) => <span className="tabular text-sm">{formatNumber(r.count)}</span> },
    { key: "total", header: "Sales", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.total)}</span> },
    {
      key: "avg",
      header: "Avg basket",
      align: "right",
      hideBelow: "sm",
      cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatMoney(r.count ? r.total / r.count : 0)}</span>,
    },
  ];

  const productColumns: DataColumn<(typeof topProducts)[number]>[] = [
    {
      key: "product",
      header: "Product",
      cell: (r) => (
        <div className="min-w-0">
          <Link href={`/products/${r.productId}`} className="block truncate font-medium text-foreground hover:text-primary">{r.name}</Link>
          <span className="block text-xs text-muted-foreground">{r.sku}</span>
        </div>
      ),
    },
    { key: "qty", header: "Qty sold", align: "right", cell: (r) => <span className="tabular text-sm">{formatNumber(r.quantity)}</span> },
    { key: "revenue", header: "Revenue", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.revenue)}</span> },
    { key: "profit", header: "Gross profit", align: "right", hideBelow: "md", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatMoney(r.profit)}</span> },
    {
      key: "margin",
      header: "Margin",
      align: "right",
      hideBelow: "lg",
      cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatPercent(pct(r.profit, r.revenue))}</span>,
    },
  ];

  const cashierColumns: DataColumn<(typeof cashiers)[number]>[] = [
    { key: "name", header: "Cashier", cell: (r) => <span className="text-sm font-medium">{r.name}</span> },
    { key: "tx", header: "Transactions", align: "right", cell: (r) => <span className="tabular text-sm">{formatNumber(r.transactions)}</span> },
    { key: "total", header: "Total", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.total)}</span> },
    { key: "avg", header: "Avg basket", align: "right", hideBelow: "sm", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatMoney(r.average)}</span> },
  ];

  const paymentColumns: DataColumn<(typeof payments)[number]>[] = [
    { key: "method", header: "Method", cell: (r) => <span className="text-sm font-medium capitalize">{r.method.toLowerCase().replaceAll("_", " ")}</span> },
    { key: "direction", header: "Direction", hideBelow: "sm", cell: (r) => <span className="text-sm text-muted-foreground capitalize">{r.direction.toLowerCase()}</span> },
    { key: "count", header: "Payments", align: "right", hideBelow: "sm", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatNumber(r.count)}</span> },
    { key: "amount", header: "Amount", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.amount)}</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales report"
        description={`Performance for ${resolved.label.toLowerCase()} (${formatDate(from)} – ${formatDate(to)}). Voided sales are excluded.`}
        backHref="/reports"
        backLabel="Reports"
        actions={
          canExport ? (
            <Button variant="outline" size="sm" render={<a href={exportDailyHref} />}>
              <Download className="size-4" aria-hidden />
              Export daily CSV
            </Button>
          ) : undefined
        }
      />

      <div className="rounded-xl border border-border bg-card p-3">
        <form className="grid gap-3 md:grid-cols-[180px_180px_180px_auto] md:items-end">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Period</span>
            <NativeSelect name="range" defaultValue={range}>
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="month">This month</option>
              <option value="custom">Custom range</option>
            </NativeSelect>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">From</span>
            <Input type="date" name="from" defaultValue={fromValue} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">To</span>
            <Input type="date" name="to" defaultValue={toValue} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" variant="outline">
              <CalendarRange className="size-4" aria-hidden />
              Apply
            </Button>
          </div>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">For a custom range, choose “Custom range” and set both dates.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total sales" value={formatMoney(summary.totalSales)} hint={`${formatNumber(summary.transactionCount)} transactions`} icon={Banknote} tone="success" />
        <StatCard label="Gross profit (est.)" value={formatMoney(summary.grossProfitEstimate)} hint={`Cost basis from sold batch cost`} icon={TrendingUp} tone="primary" />
        <StatCard label="Average basket" value={formatMoney(summary.averageBasket)} hint={`${formatNumber(summary.itemsSold)} items sold`} icon={ReceiptText} tone="info" />
        <StatCard label="Discounts / refunds" value={formatMoney(summary.discountTotal + summary.refundTotal)} hint={`${formatMoney(summary.discountTotal)} discounts, ${formatMoney(summary.refundTotal)} refunds`} icon={Users} tone="warning" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm">Daily sales</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={dayColumns} rows={byDay} getRowKey={(r) => r.day} emptyTitle="No sales in this period" emptyDescription="Completed sales in the selected range will appear here." />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3 border-b">
            <CardTitle className="text-sm">Payment mix</CardTitle>
            {canExport ? <Button variant="ghost" size="sm" render={<a href={exportPaymentsHref} />}>Export CSV</Button> : null}
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={paymentColumns} rows={payments} getRowKey={(r) => `${r.method}-${r.direction}`} emptyTitle="No payments in this period" emptyDescription="Confirmed payments in the selected range will appear here." />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 border-b">
          <CardTitle className="text-sm">Top products</CardTitle>
          {canExport ? <Button variant="ghost" size="sm" render={<a href={exportProductsHref} />}>Export CSV</Button> : null}
        </CardHeader>
        <CardContent className="p-0">
          <DataTable columns={productColumns} rows={topProducts} getRowKey={(r) => r.productId} emptyTitle="No product sales in this period" emptyDescription="Products sold in the selected range will appear here." />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 border-b">
          <CardTitle className="text-sm">Cashier performance</CardTitle>
          {canExport ? <Button variant="ghost" size="sm" render={<a href={exportCashiersHref} />}>Export CSV</Button> : null}
        </CardHeader>
        <CardContent className="p-0">
          <DataTable columns={cashierColumns} rows={cashiers} getRowKey={(r) => r.cashierId} emptyTitle="No cashier sales in this period" emptyDescription="Cashiers who completed sales in the selected range will appear here." />
        </CardContent>
      </Card>
    </div>
  );
}

export default function SalesReportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>}>
      <SalesReportContent searchParams={searchParams} />
    </Suspense>
  );
}
