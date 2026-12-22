import "server-only";

import { prisma } from "@/lib/prisma";
import type { CurrentUser } from "@/lib/auth-session";

type Severity = "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";

async function upsertNotification(input: {
  type: string;
  severity: Severity;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  userId?: string | null;
}) {
  const existing = await prisma.notification.findFirst({
    where: {
      type: input.type,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      userId: input.userId ?? null,
      readAt: null,
    },
    select: { id: true },
  });

  if (existing) {
    await prisma.notification.update({
      where: { id: existing.id },
      data: {
        severity: input.severity,
        title: input.title,
        message: input.message,
      },
    });
    return;
  }

  await prisma.notification.create({
    data: {
      type: input.type,
      severity: input.severity,
      title: input.title,
      message: input.message,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      userId: input.userId ?? null,
    },
  });
}

export async function refreshNotifications(actor?: CurrentUser) {
  const now = new Date();
  const in30 = new Date(now);
  in30.setDate(in30.getDate() + 30);
  void in30;
  const in90 = new Date(now);
  in90.setDate(in90.getDate() + 90);

  const today = new Date(now.toISOString().slice(0, 10) + "T00:00:00.000Z");
  const [lowStock, expired, expiringSoon, overdueCredit] = await Promise.all([
    prisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count
      FROM (
        SELECT p.id
        FROM "Product" p
        LEFT JOIN "StockBatch" b
          ON b."productId" = p.id
         AND b.status = 'ACTIVE'
         AND b."expiryDate" > CURRENT_DATE
         AND b."availableQty" > 0
        WHERE p."isActive" = true
        GROUP BY p.id, p."reorderLevel"
        HAVING COALESCE(SUM(b."availableQty"), 0) <= p."reorderLevel"
      ) t
    `,
    prisma.stockBatch.count({
      where: { status: "ACTIVE", availableQty: { gt: 0 }, expiryDate: { lt: today } },
    }),
    prisma.stockBatch.count({
      where: {
        status: "ACTIVE",
        availableQty: { gt: 0 },
        expiryDate: { gte: today, lte: in90 },
      },
    }),
    prisma.sale.count({
      where: { status: { in: ["CREDIT", "PARTIALLY_PAID"] }, balanceDue: { gt: 0 } },
    }),
  ]);

  const lowStockCount = lowStock[0]?.count ?? 0;

  if (lowStockCount > 0) {
    await upsertNotification({
      type: "inventory.low_stock",
      severity: lowStockCount > 20 ? "WARNING" : "INFO",
      title: "Products at or below reorder level",
      message: `${lowStockCount} product${lowStockCount === 1 ? " is" : "s are"} at or below reorder level. Review purchasing.`,
      entityType: "Product",
      entityId: "low-stock",
    });
  }

  if (expired > 0) {
    await upsertNotification({
      type: "inventory.expired",
      severity: "CRITICAL",
      title: "Expired batches still on hand",
      message: `${expired} expired batch${expired === 1 ? "" : "es"} still have on-hand quantity. Quarantine or dispose them.`,
      entityType: "StockBatch",
      entityId: "expired",
    });
  }

  if (expiringSoon > 0) {
    await upsertNotification({
      type: "inventory.expiring",
      severity: "WARNING",
      title: "Batches expiring within 90 days",
      message: `${expiringSoon} batch${expiringSoon === 1 ? "" : "es"} will expire within 90 days.`,
      entityType: "StockBatch",
      entityId: "expiring-90d",
    });
  }

  if (overdueCredit > 0) {
    await upsertNotification({
      type: "sales.credit_outstanding",
      severity: "WARNING",
      title: "Outstanding credit sales",
      message: `${overdueCredit} sale${overdueCredit === 1 ? "" : "s"} still has an unpaid balance.`,
      entityType: "Sale",
      entityId: "credit-outstanding",
    });
  }

  // Resolve stale alerts when condition clears.
  const clearIf = async (type: string, shouldClear: boolean) => {
    if (!shouldClear) return;
    await prisma.notification.updateMany({
      where: { type, readAt: null },
      data: { readAt: new Date() },
    });
  };
  await clearIf("inventory.low_stock", lowStockCount === 0);
  await clearIf("inventory.expired", expired === 0);
  await clearIf("inventory.expiring", expiringSoon === 0);
  await clearIf("sales.credit_outstanding", overdueCredit === 0);

  if (actor) { /* notifications are system-derived; no audit row needed for refresh */ }
}

export async function markNotificationRead(id: string, userId?: string | null) {
  await prisma.notification.updateMany({
    where: { id, ...(userId ? { OR: [{ userId }, { userId: null }] } : {}) },
    data: { readAt: new Date() },
  });
}

export async function markAllNotificationsRead() {
  await prisma.notification.updateMany({ where: { readAt: null }, data: { readAt: new Date() } });
}
