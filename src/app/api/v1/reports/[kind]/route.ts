import { NextResponse } from "next/server";

import { getCurrentUser, userCan } from "@/lib/auth-session";
import { resolveRange, toCsv } from "@/lib/reports";
import {
  getSalesByDay,
  getTopProducts,
  getCashierPerformance,
  getPaymentBreakdown,
  getStockValuation,
  getLowStock,
  getExpiringBatches,
  getDeadStock,
  getFinancialSummary,
  getExpensesByCategory,
} from "@/lib/services/reports";

export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

function forbidden() {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function csvResponse(filename: string, csv: string) {
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (!userCan(user, "report:read")) return forbidden();
  if (!userCan(user, "report:export")) return forbidden();

  const { kind } = await params;
  const url = new URL(request.url);
  const filters = Object.fromEntries(url.searchParams.entries());
  const section = (filters.section ?? "").trim();
  const { from, to, range } = resolveRange(filters);
  const stamp = `${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}`;

  if (kind === "sales") {
    if (section === "daily" || section === "") {
      const rows = await getSalesByDay({ from, to });
      return csvResponse(
        `sales-daily-${stamp}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "day", header: "Date" },
          { key: "count", header: "Transactions" },
          { key: "total", header: "Sales total (GHS)" },
        ]),
      );
    }

    if (section === "products") {
      const rows = await getTopProducts({ from, to }, 200);
      return csvResponse(
        `sales-products-${stamp}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "sku", header: "SKU" },
          { key: "name", header: "Product" },
          { key: "quantity", header: "Quantity sold" },
          { key: "revenue", header: "Revenue (GHS)" },
          { key: "cost", header: "Cost (GHS)" },
          { key: "profit", header: "Gross profit (GHS)" },
        ]),
      );
    }

    if (section === "cashiers") {
      const rows = await getCashierPerformance({ from, to });
      return csvResponse(
        `sales-cashiers-${stamp}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "name", header: "Cashier" },
          { key: "transactions", header: "Transactions" },
          { key: "total", header: "Total (GHS)" },
          { key: "average", header: "Average basket (GHS)" },
        ]),
      );
    }

    if (section === "payments") {
      const rows = await getPaymentBreakdown({ from, to });
      return csvResponse(
        `sales-payments-${stamp}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "method", header: "Method" },
          { key: "direction", header: "Direction" },
          { key: "count", header: "Count" },
          { key: "amount", header: "Amount (GHS)" },
        ]),
      );
    }

    return badRequest("Unknown sales report section.");
  }

  if (kind === "stock") {
    if (section === "valuation" || section === "") {
      const { rows } = await getStockValuation();
      return csvResponse(
        `stock-valuation-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "sku", header: "SKU" },
          { key: "name", header: "Product" },
          { key: "unit", header: "Unit" },
          { key: "onHand", header: "On hand" },
          { key: "valueAtCost", header: "Value at cost (GHS)" },
          { key: "sellingValue", header: "Value at selling price (GHS)" },
        ]),
      );
    }

    if (section === "low") {
      const rows = await getLowStock();
      return csvResponse(
        `stock-low-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "sku", header: "SKU" },
          { key: "name", header: "Product" },
          { key: "unit", header: "Unit" },
          { key: "onHand", header: "On hand" },
          { key: "reorderLevel", header: "Reorder level" },
          { key: "deficit", header: "Deficit" },
        ]),
      );
    }

    if (section === "expiry") {
      const days = Math.max(1, Number(filters.days ?? "90") || 90);
      const rows = await getExpiringBatches(days);
      return csvResponse(
        `stock-expiry-${days}d-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(
          rows.map((r) => ({
            ...r,
            expiryDate: r.expiryDate.toISOString().slice(0, 10),
          })) as unknown as Record<string, unknown>[],
          [
            { key: "sku", header: "SKU" },
            { key: "productName", header: "Product" },
            { key: "batchNumber", header: "Batch" },
            { key: "expiryDate", header: "Expiry date" },
            { key: "daysLeft", header: "Days left" },
            { key: "availableQty", header: "Available qty" },
            { key: "unitCost", header: "Unit cost (GHS)" },
            { key: "valueAtRisk", header: "Value at risk (GHS)" },
            { key: "status", header: "Batch status" },
          ],
        ),
      );
    }

    if (section === "dead") {
      const days = Math.max(1, Number(filters.days ?? "60") || 60);
      const rows = await getDeadStock(days);
      return csvResponse(
        `stock-dead-${days}d-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(
          rows.map((r) => ({
            ...r,
            lastSoldAt: r.lastSoldAt ? r.lastSoldAt.toISOString().slice(0, 10) : "",
          })) as unknown as Record<string, unknown>[],
          [
            { key: "sku", header: "SKU" },
            { key: "name", header: "Product" },
            { key: "onHand", header: "On hand" },
            { key: "valueAtCost", header: "Value at cost (GHS)" },
            { key: "lastSoldAt", header: "Last sold" },
          ],
        ),
      );
    }

    return badRequest("Unknown stock report section.");
  }

  if (kind === "financial") {
    if (!userCan(user, "report:financial")) return forbidden();

    if (section === "summary" || section === "") {
      const summary = await getFinancialSummary({ from, to });
      const rows = [
        { metric: "Revenue (sales)", amount: summary.revenue },
        { metric: "Cost of goods sold", amount: summary.cogs },
        { metric: "Gross profit", amount: summary.grossProfit },
        { metric: "Expenses", amount: summary.expenses },
        { metric: "Net profit", amount: summary.netProfit },
        { metric: "Refunds", amount: summary.refunds },
        { metric: "Cash in (confirmed)", amount: summary.cashIn },
        { metric: "Cash out (confirmed)", amount: summary.cashOut },
        { metric: "Outstanding receivables (all open)", amount: summary.outstandingReceivables },
        { metric: "Inventory value at cost (current)", amount: summary.inventoryValueAtCost },
      ];
      return csvResponse(
        `financial-summary-${stamp}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "metric", header: "Metric" },
          { key: "amount", header: "Amount (GHS)" },
        ]),
      );
    }

    if (section === "expenses") {
      const rows = await getExpensesByCategory({ from, to });
      return csvResponse(
        `financial-expenses-${stamp}.csv`,
        toCsv(rows as unknown as Record<string, unknown>[], [
          { key: "category", header: "Category" },
          { key: "count", header: "Entries" },
          { key: "amount", header: "Amount (GHS)" },
        ]),
      );
    }

    return badRequest("Unknown financial report section.");
  }

  return badRequest("Unknown report.");
}
