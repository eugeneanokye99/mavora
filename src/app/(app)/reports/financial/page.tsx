import { Suspense } from "react";
import { CalendarRange, CircleDollarSign, Download, TrendingDown, TrendingUp, Wallet } from "lucide-react";

import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDate, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { first, resolveRange, dateParam, pct } from "@/lib/reports";
import { getFinancialSummary, getExpensesByCategory, getPaymentBreakdown } from "@/lib/services/reports";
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

async function FinancialReportContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("report:financial");
  const canExport = userCan(user, "report:export");

  const filters = await searchParams;
  const resolved = resolveRange(filters);
  const { from, to, range } = resolved;
  const fromValue = first(filters.from) ?? dateParam(from);
  const toValue = first(filters.to) ?? dateParam(to);

  const [summary, expenseCategories, payments] = await Promise.all([
    getFinancialSummary({ from, to }),
    getExpensesByCategory({ from, to }),
    getPaymentBreakdown({ from, to }),
  ]);

  const exportHref = rangeHref("/api/v1/reports/financial", {
    section: "summary",
    range,
    from: range === "custom" ? fromValue : undefined,
    to: range === "custom" ? toValue : undefined,
  });
  const exportExpensesHref = rangeHref("/api/v1/reports/financial", {
    section: "expenses",
    range,
    from: range === "custom" ? fromValue : undefined,
    to: range === "custom" ? toValue : undefined,
  });

  const margin = pct(summary.grossProfit, summary.revenue);
  const netMargin = pct(summary.netProfit, summary.revenue);

  const expenseColumns: DataColumn<(typeof expenseCategories)[number]>[] = [
    { key: "category", header: "Category", cell: (r) => <span className="text-sm font-medium">{r.category}</span> },
    { key: "count", header: "Entries", align: "right", hideBelow: "sm", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatNumber(r.count)}</span> },
    { key: "amount", header: "Amount", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.amount)}</span> },
    { key: "share", header: "Share", align: "right", hideBelow: "sm", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatPercent(pct(r.amount, summary.expenses))}</span> },
  ];

  const paymentColumns: DataColumn<(typeof payments)[number]>[] = [
    { key: "method", header: "Method", cell: (r) => <span className="text-sm font-medium capitalize">{r.method.toLowerCase().replaceAll("_", " ")}</span> },
    { key: "direction", header: "Direction", hideBelow: "sm", cell: (r) => <span className="text-sm text-muted-foreground capitalize">{r.direction.toLowerCase()}</span> },
    { key: "count", header: "Count", align: "right", hideBelow: "sm", cell: (r) => <span className="tabular text-sm text-muted-foreground">{formatNumber(r.count)}</span> },
    { key: "amount", header: "Amount", align: "right", cell: (r) => <span className="tabular text-sm font-medium">{formatMoney(r.amount)}</span> },
  ];

  const summaryRows = [
    { label: "Revenue (sales, excl. voided)", value: summary.revenue, tone: "default" as const },
    { label: "Cost of goods sold (sold batch cost)", value: summary.cogs, tone: "muted" as const },
    { label: "Gross profit", value: summary.grossProfit, tone: "good" as const },
    { label: "Operating expenses", value: summary.expenses, tone: "muted" as const },
    { label: "Net profit (gross profit − expenses)", value: summary.netProfit, tone: summary.netProfit >= 0 ? ("good" as const) : ("bad" as const) },
    { label: "Refunds recorded", value: summary.refunds, tone: "muted" as const },
    { label: "Cash/payments in (confirmed)", value: summary.cashIn, tone: "default" as const },
    { label: "Cash/payments out (confirmed)", value: summary.cashOut, tone: "muted" as const },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial summary"
        description={`Profit and cash position for ${resolved.label.toLowerCase()} (${formatDate(from)} – ${formatDate(to)}).`}
        backHref="/reports"
        backLabel="Reports"
        actions={
          canExport ? (
            <Button variant="outline" size="sm" render={<a href={exportHref} />}>
              <Download className="size-4" aria-hidden />
              Export CSV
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
          <Button type="submit" variant="outline">
            <CalendarRange className="size-4" aria-hidden />
            Apply
          </Button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue" value={formatMoney(summary.revenue)} hint="Completed sales (excl. voided)" icon={CircleDollarSign} tone="success" />
        <StatCard label="Gross profit" value={formatMoney(summary.grossProfit)} hint={`${formatPercent(margin)} margin`} icon={TrendingUp} tone="primary" />
        <StatCard label="Expenses" value={formatMoney(summary.expenses)} hint="Recorded operating expenses" icon={TrendingDown} tone="warning" />
        <StatCard label="Net profit" value={formatMoney(summary.netProfit)} hint={`${formatPercent(netMargin)} net margin`} icon={Wallet} tone={summary.netProfit >= 0 ? "success" : "danger"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm">Profit summary</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {summaryRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 px-4 py-3">
                  <span className="text-sm text-muted-foreground">{row.label}</span>
                  <span className={
                    row.tone === "good"
                      ? "tabular text-sm font-semibold text-success"
                      : row.tone === "bad"
                        ? "tabular text-sm font-semibold text-destructive"
                        : row.tone === "muted"
                          ? "tabular text-sm text-foreground"
                          : "tabular text-sm font-medium text-foreground"
                  }>
                    {formatMoney(row.value)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm">Position (current)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-sm text-muted-foreground">Outstanding receivables (all open credit)</span>
                <span className="tabular text-sm font-medium text-warning">{formatMoney(summary.outstandingReceivables)}</span>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-sm text-muted-foreground">Inventory value at cost (current)</span>
                <span className="tabular text-sm font-medium">{formatMoney(summary.inventoryValueAtCost)}</span>
              </div>
            </div>
            <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              Receivables and inventory value are current snapshots (not limited to the selected date range). Revenue, costs, expenses and cash movement use the selected range.
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3 border-b">
            <CardTitle className="text-sm">Expenses by category</CardTitle>
            {canExport ? <Button variant="ghost" size="sm" render={<a href={exportExpensesHref} />}>Export CSV</Button> : null}
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={expenseColumns} rows={expenseCategories} getRowKey={(r) => r.category} emptyTitle="No expenses in this period" emptyDescription="Recorded expenses in the selected range will appear here." />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm">Cash / payment movement</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={paymentColumns} rows={payments} getRowKey={(r) => `${r.method}-${r.direction}`} emptyTitle="No payments in this period" emptyDescription="Confirmed payments in the selected range will appear here." />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function FinancialReportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>}>
      <FinancialReportContent searchParams={searchParams} />
    </Suspense>
  );
}

