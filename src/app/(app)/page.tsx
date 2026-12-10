import Link from "next/link";
import { Suspense } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CircleDollarSign,
  PackageX,
  Plus,
  ReceiptText,
  ShoppingCart,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-session";
import { formatDate, formatMoney, formatQuantity, formatTime, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type LowStockRow = {
  id: string;
  name: string;
  unit: string;
  reorderLevel: string;
  stock: string;
};

function accraGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hour12: false,
      timeZone: "Africa/Accra",
    }).format(new Date()),
  );

  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

async function DashboardContent() {
  const user = await requireUser();

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const startOfTomorrow = new Date(startOfToday);
  startOfTomorrow.setUTCDate(startOfTomorrow.getUTCDate() + 1);
  const expiryWindow = new Date(startOfToday);
  expiryWindow.setUTCDate(expiryWindow.getUTCDate() + 90);

  const [todaySales, recentSales, expiring, expiringCount, lowStock, credit, unreadNotifications] =
    await Promise.all([
      prisma.sale.aggregate({
        where: {
          soldAt: { gte: startOfToday, lt: startOfTomorrow },
          status: { notIn: ["VOIDED", "REFUNDED"] },
        },
        _sum: { total: true },
        _count: true,
      }),
      prisma.sale.findMany({
        orderBy: { soldAt: "desc" },
        take: 6,
        select: {
          id: true,
          number: true,
          total: true,
          status: true,
          soldAt: true,
          customer: { select: { name: true } },
          _count: { select: { items: true } },
        },
      }),
      prisma.stockBatch.findMany({
        where: {
          status: "ACTIVE",
          availableQty: { gt: 0 },
          expiryDate: { gt: startOfToday, lte: expiryWindow },
        },
        orderBy: { expiryDate: "asc" },
        take: 6,
        select: {
          id: true,
          batchNumber: true,
          expiryDate: true,
          availableQty: true,
          product: { select: { name: true, unit: true } },
        },
      }),
      prisma.stockBatch.count({
        where: {
          status: "ACTIVE",
          availableQty: { gt: 0 },
          expiryDate: { gt: startOfToday, lte: expiryWindow },
        },
      }),
      prisma.$queryRaw<LowStockRow[]>`
        SELECT p.id, p.name, p.unit, p."reorderLevel",
               COALESCE(SUM(b."availableQty"), 0) AS stock
        FROM "Product" p
        LEFT JOIN "StockBatch" b
          ON b."productId" = p.id
         AND b.status = 'ACTIVE'
         AND b."expiryDate" > CURRENT_DATE
        WHERE p.status = 'ACTIVE'
        GROUP BY p.id, p.name, p.unit, p."reorderLevel"
        HAVING COALESCE(SUM(b."availableQty"), 0) <= p."reorderLevel"
        ORDER BY stock ASC
        LIMIT 6
      `,
      prisma.customer.aggregate({
        where: { balance: { gt: 0 } },
        _sum: { balance: true },
        _count: true,
      }),
      prisma.notification.count({
        where: {
          readAt: null,
          OR: [{ userId: null }, { userId: user.id }],
        },
      }),
    ]);

  const firstName = user.name.split(" ")[0];
  const canSell = user.permissions.includes("sale:create");
  const canWriteProducts = user.permissions.includes("product:write");

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${accraGreeting()}, ${firstName}`}
        description="Here is how Mavora Pharmacy is doing today."
        actions={
          <>
            {canWriteProducts ? (
              <Button variant="outline" size="sm" render={<Link href="/products/new" />}>
                <Plus className="size-4" aria-hidden />
                Add product
              </Button>
            ) : null}
            {canSell ? (
              <Button size="sm" render={<Link href="/pos" />}>
                <ShoppingCart className="size-4" aria-hidden />
                New sale
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Sales today"
          value={formatMoney(todaySales._sum.total ?? 0)}
          hint={`${todaySales._count} transaction${todaySales._count === 1 ? "" : "s"}`}
          icon={CircleDollarSign}
          tone="success"
        />
        <StatCard
          label="Outstanding credit"
          value={formatMoney(credit._sum.balance ?? 0)}
          hint={`${credit._count} customer account${credit._count === 1 ? "" : "s"}`}
          icon={Banknote}
          tone={toNumber(credit._sum.balance) > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Expiring in 90 days"
          value={String(expiringCount)}
          hint="Active batches with stock"
          icon={CalendarClock}
          tone={expiringCount > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Low stock items"
          value={String(lowStock.length)}
          hint={lowStock.length >= 6 ? "Showing first 6" : "At or below reorder level"}
          icon={AlertTriangle}
          tone={lowStock.length > 0 ? "danger" : "default"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-7">
        <Card className="xl:col-span-4">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <ReceiptText className="size-4 text-muted-foreground" aria-hidden />
              Recent sales
            </CardTitle>
            <Button variant="ghost" size="sm" render={<Link href="/sales" />}>
              View all
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Button>
          </CardHeader>
          <CardContent className="px-0">
            {recentSales.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No sales recorded yet"
                description="Completed sales will appear here with their totals and cashier."
                action={
                  canSell ? (
                    <Button size="sm" render={<Link href="/pos" />}>
                      Start a sale
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="divide-y divide-border">
                {recentSales.map((sale) => (
                  <li key={sale.id}>
                    <Link
                      href={`/sales/${sale.id}`}
                      className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <ReceiptText className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {sale.number}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {sale.customer?.name ?? "Walk-in customer"} · {sale._count.items} item
                          {sale._count.items === 1 ? "" : "s"} · {formatTime(sale.soldAt)}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="tabular block text-sm font-medium text-foreground">
                          {formatMoney(sale.total)}
                        </span>
                        <StatusBadge status={sale.status} className="mt-0.5" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
              Expiring soon
            </CardTitle>
            <Button variant="ghost" size="sm" render={<Link href="/inventory/batches" />}>
              View all
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Button>
          </CardHeader>
          <CardContent className="px-0">
            {expiring.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="No near-expiry stock"
                description="Nothing in active stock expires within the next 90 days."
              />
            ) : (
              <ul className="divide-y divide-border">
                {expiring.map((batch) => (
                  <li key={batch.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {batch.product.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {batch.batchNumber} · {formatQuantity(batch.availableQty)} {batch.product.unit}
                      </span>
                    </span>
                    <span className="text-right text-xs">
                      <span className="block font-medium text-warning">{formatDate(batch.expiryDate)}</span>
                      <span className="block text-muted-foreground">expiry</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <PackageX className="size-4 text-muted-foreground" aria-hidden />
              Reorder soon
            </CardTitle>
            <Button variant="ghost" size="sm" render={<Link href="/inventory" />}>
              Stock overview
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Button>
          </CardHeader>
          <CardContent className="px-0">
            {lowStock.length === 0 ? (
              <EmptyState
                icon={PackageX}
                title="Stock levels look healthy"
                description="No active product is at or below its reorder level."
              />
            ) : (
              <ul className="divide-y divide-border">
                {lowStock.map((row) => {
                  const stock = toNumber(row.stock);
                  return (
                    <li key={row.id} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="min-w-0 flex-1">
                        <Link
                          href={`/products/${row.id}`}
                          className="block truncate text-sm font-medium text-foreground hover:text-primary"
                        >
                          {row.name}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          Reorder at {formatQuantity(row.reorderLevel)} {row.unit}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "tabular shrink-0 rounded-md px-2 py-1 text-xs font-medium",
                          stock <= 0
                            ? "bg-destructive/10 text-destructive"
                            : "bg-warning/15 text-warning",
                        )}
                      >
                        {stock <= 0 ? "Out of stock" : `${formatQuantity(stock)} ${row.unit}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-muted-foreground" aria-hidden />
              Needs attention
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <AttentionRow
              href="/inventory/batches"
              label="Batches approaching expiry"
              value={expiringCount}
              tone={expiringCount > 0 ? "warning" : "neutral"}
            />
            <AttentionRow
              href="/inventory"
              label="Products to reorder"
              value={lowStock.length}
              tone={lowStock.length > 0 ? "danger" : "neutral"}
            />
            <AttentionRow
              href="/sales?status=CREDIT"
              label="Customer accounts with balances"
              value={credit._count}
              tone={credit._count > 0 ? "warning" : "neutral"}
            />
            <AttentionRow
              href="/notifications"
              label="Unread notifications"
              value={unreadNotifications}
              tone={unreadNotifications > 0 ? "info" : "neutral"}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function AttentionRow({
  href,
  label,
  value,
  tone,
}: {
  href: string;
  label: string;
  value: number;
  tone: "warning" | "danger" | "info" | "neutral";
}) {
  const toneClass = {
    warning: "bg-warning/15 text-warning",
    danger: "bg-destructive/10 text-destructive",
    info: "bg-info/10 text-info",
    neutral: "bg-muted text-muted-foreground",
  }[tone];

  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:bg-muted/40"
    >
      <span className="truncate text-foreground">{label}</span>
      <span className={cn("tabular shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold", toneClass)}>
        {value}
      </span>
    </Link>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-7">
        <Skeleton className="h-80 rounded-xl xl:col-span-4" />
        <Skeleton className="h-80 rounded-xl xl:col-span-3" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
