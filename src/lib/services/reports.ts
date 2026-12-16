import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

export type ReportRange = { from: Date; to: Date };

function moneyNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type SalesSummary = {
  totalSales: number;
  transactionCount: number;
  averageBasket: number;
  discountTotal: number;
  refundTotal: number;
  cashReceived: number;
  creditOutstandingInRange: number;
  grossProfitEstimate: number;
  itemsSold: number;
};

export async function getSalesSummary(range: ReportRange): Promise<SalesSummary> {
  const where: Prisma.SaleWhereInput = {
    soldAt: { gte: range.from, lte: range.to },
    status: { notIn: ["VOIDED"] },
  };

  const [totals, refunds, cashIn, items] = await Promise.all([
    prisma.sale.aggregate({
      where,
      _sum: { total: true, discountTotal: true, balanceDue: true },
      _count: { _all: true },
    }),
    prisma.salesReturn.aggregate({
      where: { createdAt: { gte: range.from, lte: range.to } },
      _sum: { refundAmount: true },
    }),
    prisma.payment.aggregate({
      where: {
        paidAt: { gte: range.from, lte: range.to },
        status: "CONFIRMED",
        direction: "IN",
      },
      _sum: { amount: true },
    }),
    prisma.saleItem.aggregate({
      where: { sale: where },
      _sum: { quantity: true, lineTotal: true },
    }),
  ]);

  // Profit estimate: net line total minus unitCost*qty for items sold in range.
  // Uses unitCost captured on the sale item (weighted average at time of sale).
  const profitRows = await prisma.$queryRaw<{ revenue: string; cost: string }[]>`
    SELECT
      COALESCE(SUM(si."lineTotal"), 0)::text AS revenue,
      COALESCE(SUM(si.quantity * COALESCE(si."unitCost", 0)), 0)::text AS cost
    FROM "SaleItem" si
    INNER JOIN "Sale" s ON s.id = si."saleId"
    WHERE s."soldAt" >= ${range.from}
      AND s."soldAt" <= ${range.to}
      AND s.status NOT IN ('VOIDED')
  `;
  const profit = profitRows[0];

  const totalSales = moneyNumber(totals._sum.total);
  const transactionCount = totals._count._all;

  return {
    totalSales: round2(totalSales),
    transactionCount,
    averageBasket: transactionCount > 0 ? round2(totalSales / transactionCount) : 0,
    discountTotal: round2(moneyNumber(totals._sum.discountTotal)),
    refundTotal: round2(moneyNumber(refunds._sum.refundAmount)),
    cashReceived: round2(moneyNumber(cashIn._sum.amount)),
    creditOutstandingInRange: round2(moneyNumber(totals._sum.balanceDue)),
    grossProfitEstimate: round2(moneyNumber(profit?.revenue) - moneyNumber(profit?.cost)),
    itemsSold: round2(moneyNumber(items._sum.quantity)),
  };
}

export type SalesByDay = { day: string; total: number; count: number };

export async function getSalesByDay(range: ReportRange): Promise<SalesByDay[]> {
  const rows = await prisma.$queryRaw<{ day: string; total: string; count: number }[]>`
    SELECT to_char((s."soldAt" AT TIME ZONE 'Africa/Accra')::date, 'YYYY-MM-DD') AS day,
           COALESCE(SUM(s.total), 0)::text AS total,
           COUNT(*)::int AS count
    FROM "Sale" s
    WHERE s."soldAt" >= ${range.from}
      AND s."soldAt" <= ${range.to}
      AND s.status NOT IN ('VOIDED')
    GROUP BY 1
    ORDER BY 1 ASC
  `;
  return rows.map((r) => ({
    day: r.day,
    total: round2(moneyNumber(r.total)),
    count: r.count,
  }));
}

export type TopProductRow = {
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  revenue: number;
  cost: number;
  profit: number;
};

export async function getTopProducts(range: ReportRange, limit = 15): Promise<TopProductRow[]> {
  const rows = await prisma.$queryRaw<{
    productId: string;
    name: string;
    sku: string;
    quantity: string;
    revenue: string;
    cost: string;
  }[]>`
    SELECT
      p.id AS "productId",
      p.name,
      p.sku,
      COALESCE(SUM(si.quantity), 0)::text AS quantity,
      COALESCE(SUM(si."lineTotal"), 0)::text AS revenue,
      COALESCE(SUM(si.quantity * COALESCE(si."unitCost", 0)), 0)::text AS cost
    FROM "SaleItem" si
    INNER JOIN "Sale" s ON s.id = si."saleId"
    INNER JOIN "Product" p ON p.id = si."productId"
    WHERE s."soldAt" >= ${range.from}
      AND s."soldAt" <= ${range.to}
      AND s.status NOT IN ('VOIDED')
    GROUP BY p.id, p.name, p.sku
    ORDER BY SUM(si."lineTotal") DESC
    LIMIT ${limit}
  `;

  return rows.map((r) => {
    const revenue = moneyNumber(r.revenue);
    const cost = moneyNumber(r.cost);
    return {
      productId: r.productId,
      name: r.name,
      sku: r.sku,
      quantity: round2(moneyNumber(r.quantity)),
      revenue: round2(revenue),
      cost: round2(cost),
      profit: round2(revenue - cost),
    };
  });
}

export type CashierPerformanceRow = {
  cashierId: string;
  name: string;
  transactions: number;
  total: number;
  average: number;
};

export async function getCashierPerformance(range: ReportRange): Promise<CashierPerformanceRow[]> {
  const rows = await prisma.$queryRaw<{ cashierId: string; name: string; transactions: number; total: string }[]>`
    SELECT
      u.id AS "cashierId",
      u.name,
      COUNT(*)::int AS transactions,
      COALESCE(SUM(s.total), 0)::text AS total
    FROM "Sale" s
    INNER JOIN "User" u ON u.id = s."cashierId"
    WHERE s."soldAt" >= ${range.from}
      AND s."soldAt" <= ${range.to}
      AND s.status NOT IN ('VOIDED')
    GROUP BY u.id, u.name
    ORDER BY SUM(s.total) DESC
  `;
  return rows.map((r) => {
    const total = moneyNumber(r.total);
    return {
      cashierId: r.cashierId,
      name: r.name,
      transactions: r.transactions,
      total: round2(total),
      average: r.transactions > 0 ? round2(total / r.transactions) : 0,
    };
  });
}

export type PaymentBreakdownRow = { method: string; direction: string; amount: number; count: number };

export async function getPaymentBreakdown(range: ReportRange): Promise<PaymentBreakdownRow[]> {
  const rows = await prisma.payment.groupBy({
    by: ["method", "direction"],
    where: { paidAt: { gte: range.from, lte: range.to }, status: "CONFIRMED" },
    _sum: { amount: true },
    _count: { _all: true },
  });
  return rows
    .map((r) => ({
      method: r.method,
      direction: r.direction,
      amount: round2(moneyNumber(r._sum.amount)),
      count: r._count._all,
    }))
    .sort((a, b) => b.amount - a.amount);
}

// ---------- Stock reports ----------

export type StockValuationRow = {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  onHand: number;
  valueAtCost: number;
  sellingValue: number;
};

export async function getStockValuation(): Promise<{ rows: StockValuationRow[]; totalCost: number; totalSelling: number }> {
  const rows = await prisma.$queryRaw<{
    productId: string;
    name: string;
    sku: string;
    unit: string;
    onHand: string;
    valueAtCost: string;
    sellingValue: string;
  }[]>`
    SELECT
      p.id AS "productId",
      p.name,
      p.sku,
      p.unit,
      COALESCE(SUM(b."availableQty") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0)::text AS "onHand",
      COALESCE(SUM(b."availableQty" * b."unitCost") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0)::text AS "valueAtCost",
      COALESCE(SUM(b."availableQty" * b."sellingPrice") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0)::text AS "sellingValue"
    FROM "Product" p
    LEFT JOIN "StockBatch" b ON b."productId" = p.id
    WHERE p.status = 'ACTIVE'
    GROUP BY p.id, p.name, p.sku, p.unit
    ORDER BY COALESCE(SUM(b."availableQty" * b."unitCost") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0) DESC
  `;

  const mapped = rows.map((r) => ({
    productId: r.productId,
    name: r.name,
    sku: r.sku,
    unit: r.unit,
    onHand: round2(moneyNumber(r.onHand)),
    valueAtCost: round2(moneyNumber(r.valueAtCost)),
    sellingValue: round2(moneyNumber(r.sellingValue)),
  }));

  return {
    rows: mapped,
    totalCost: round2(mapped.reduce((s, r) => s + r.valueAtCost, 0)),
    totalSelling: round2(mapped.reduce((s, r) => s + r.sellingValue, 0)),
  };
}

export type LowStockRow = {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  reorderLevel: number;
  onHand: number;
  deficit: number;
};

export async function getLowStock(): Promise<LowStockRow[]> {
  const rows = await prisma.$queryRaw<{
    productId: string;
    name: string;
    sku: string;
    unit: string;
    reorderLevel: string;
    onHand: string;
  }[]>`
    SELECT p.id AS "productId", p.name, p.sku, p.unit,
           p."reorderLevel"::text AS "reorderLevel",
           COALESCE(SUM(b."availableQty") FILTER (
             WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE
               AND b."locationId" IN (SELECT id FROM "StockLocation" WHERE "isSellable" = true)
           ), 0)::text AS "onHand"
    FROM "Product" p
    LEFT JOIN "StockBatch" b ON b."productId" = p.id
    WHERE p.status = 'ACTIVE'
    GROUP BY p.id, p.name, p.sku, p.unit, p."reorderLevel"
    HAVING COALESCE(SUM(b."availableQty") FILTER (
             WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE
               AND b."locationId" IN (SELECT id FROM "StockLocation" WHERE "isSellable" = true)
           ), 0) <= p."reorderLevel"
    ORDER BY (COALESCE(SUM(b."availableQty") FILTER (
             WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE
               AND b."locationId" IN (SELECT id FROM "StockLocation" WHERE "isSellable" = true)
           ), 0) - p."reorderLevel") ASC, p.name ASC
  `;
  return rows.map((r) => {
    const onHand = moneyNumber(r.onHand);
    const reorderLevel = moneyNumber(r.reorderLevel);
    return {
      productId: r.productId,
      name: r.name,
      sku: r.sku,
      unit: r.unit,
      reorderLevel,
      onHand,
      deficit: round2(Math.max(0, reorderLevel - onHand)),
    };
  });
}

export type ExpiringBatchRow = {
  batchId: string;
  productId: string;
  productName: string;
  sku: string;
  batchNumber: string;
  expiryDate: Date;
  daysLeft: number;
  availableQty: number;
  unitCost: number;
  valueAtRisk: number;
  status: string;
};

export async function getExpiringBatches(withinDays = 90): Promise<ExpiringBatchRow[]> {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const cutoff = new Date(today);
  cutoff.setUTCDate(cutoff.getUTCDate() + withinDays);

  const rows = await prisma.stockBatch.findMany({
    where: {
      availableQty: { gt: 0 },
      expiryDate: { lte: cutoff },
      status: { in: ["ACTIVE", "EXPIRED", "QUARANTINED"] },
    },
    orderBy: [{ expiryDate: "asc" }, { product: { name: "asc" } }],
    select: {
      id: true,
      batchNumber: true,
      expiryDate: true,
      availableQty: true,
      unitCost: true,
      status: true,
      product: { select: { id: true, name: true, sku: true } },
    },
    take: 200,
  });

  return rows.map((r) => {
    const daysLeft = Math.round((r.expiryDate.getTime() - today.getTime()) / 86400000);
    const qty = moneyNumber(r.availableQty);
    const cost = moneyNumber(r.unitCost);
    return {
      batchId: r.id,
      productId: r.product.id,
      productName: r.product.name,
      sku: r.product.sku,
      batchNumber: r.batchNumber,
      expiryDate: r.expiryDate,
      daysLeft,
      availableQty: qty,
      unitCost: cost,
      valueAtRisk: round2(qty * cost),
      status: r.status,
    };
  });
}

export type DeadStockRow = {
  productId: string;
  name: string;
  sku: string;
  onHand: number;
  valueAtCost: number;
  lastSoldAt: Date | null;
};

export async function getDeadStock(days = 60): Promise<DeadStockRow[]> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);

  const rows = await prisma.$queryRaw<{
    productId: string;
    name: string;
    sku: string;
    onHand: string;
    valueAtCost: string;
    lastSoldAt: Date | null;
  }[]>`
    SELECT
      p.id AS "productId",
      p.name,
      p.sku,
      COALESCE(SUM(b."availableQty") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0)::text AS "onHand",
      COALESCE(SUM(b."availableQty" * b."unitCost") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0)::text AS "valueAtCost",
      MAX(s."soldAt") AS "lastSoldAt"
    FROM "Product" p
    LEFT JOIN "StockBatch" b ON b."productId" = p.id
    LEFT JOIN "SaleItem" si ON si."productId" = p.id
    LEFT JOIN "Sale" s ON s.id = si."saleId" AND s.status NOT IN ('VOIDED')
    WHERE p.status = 'ACTIVE'
    GROUP BY p.id, p.name, p.sku
    HAVING COALESCE(SUM(b."availableQty") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0) > 0
       AND (MAX(s."soldAt") IS NULL OR MAX(s."soldAt") < ${since})
    ORDER BY COALESCE(SUM(b."availableQty" * b."unitCost") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE), 0) DESC
    LIMIT 100
  `;

  return rows.map((r) => ({
    productId: r.productId,
    name: r.name,
    sku: r.sku,
    onHand: round2(moneyNumber(r.onHand)),
    valueAtCost: round2(moneyNumber(r.valueAtCost)),
    lastSoldAt: r.lastSoldAt,
  }));
}

// ---------- Financial reports ----------

export type FinancialSummary = {
  revenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  refunds: number;
  cashIn: number;
  cashOut: number;
  outstandingReceivables: number;
  inventoryValueAtCost: number;
};

export async function getFinancialSummary(range: ReportRange): Promise<FinancialSummary> {
  const [sales, refunds, expenses, cashIn, cashOut, receivables, inventory] = await Promise.all([
    prisma.$queryRaw<{ revenue: string; cost: string }[]>`
      SELECT
        COALESCE(SUM(si."lineTotal"), 0)::text AS revenue,
        COALESCE(SUM(si.quantity * COALESCE(si."unitCost", 0)), 0)::text AS cost
      FROM "SaleItem" si
      INNER JOIN "Sale" s ON s.id = si."saleId"
      WHERE s."soldAt" >= ${range.from} AND s."soldAt" <= ${range.to}
        AND s.status NOT IN ('VOIDED')
    `,
    prisma.salesReturn.aggregate({
      where: { createdAt: { gte: range.from, lte: range.to } },
      _sum: { refundAmount: true },
    }),
    prisma.expense.aggregate({
      where: { paidAt: { gte: range.from, lte: range.to } },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { paidAt: { gte: range.from, lte: range.to }, status: "CONFIRMED", direction: "IN" },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { paidAt: { gte: range.from, lte: range.to }, status: "CONFIRMED", direction: "OUT" },
      _sum: { amount: true },
    }),
    prisma.sale.aggregate({
      where: { balanceDue: { gt: 0 }, status: { notIn: ["VOIDED", "REFUNDED"] } },
      _sum: { balanceDue: true },
    }),
    prisma.$queryRaw<{ value: string }[]>`
      SELECT COALESCE(SUM(b."availableQty" * b."unitCost") FILTER (
        WHERE b.status = 'ACTIVE' AND b."expiryDate" > CURRENT_DATE
      ), 0)::text AS value
      FROM "StockBatch" b
    `,
  ]);

  const revenue = moneyNumber(sales[0]?.revenue);
  const cogs = moneyNumber(sales[0]?.cost);
  const grossProfit = revenue - cogs;
  const expenseTotal = moneyNumber(expenses._sum.amount);
  const refundTotal = moneyNumber(refunds._sum.refundAmount);

  return {
    revenue: round2(revenue),
    cogs: round2(cogs),
    grossProfit: round2(grossProfit),
    expenses: round2(expenseTotal),
    netProfit: round2(grossProfit - expenseTotal),
    refunds: round2(refundTotal),
    cashIn: round2(moneyNumber(cashIn._sum.amount)),
    cashOut: round2(moneyNumber(cashOut._sum.amount)),
    outstandingReceivables: round2(moneyNumber(receivables._sum.balanceDue)),
    inventoryValueAtCost: round2(moneyNumber(inventory[0]?.value)),
  };
}

export type ExpenseByCategoryRow = { category: string; amount: number; count: number };

export async function getExpensesByCategory(range: ReportRange): Promise<ExpenseByCategoryRow[]> {
  const rows = await prisma.expense.groupBy({
    by: ["categoryId"],
    where: { paidAt: { gte: range.from, lte: range.to } },
    _sum: { amount: true },
    _count: { _all: true },
  });
  const categories = await prisma.expenseCategory.findMany({ select: { id: true, name: true } });
  const nameById = new Map(categories.map((c) => [c.id, c.name]));
  return rows
    .map((r) => ({
      category: nameById.get(r.categoryId) ?? "Unknown",
      amount: round2(moneyNumber(r._sum.amount)),
      count: r._count._all,
    }))
    .sort((a, b) => b.amount - a.amount);
}
