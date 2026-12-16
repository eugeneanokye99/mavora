import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Banknote,
  ClipboardList,
  CreditCard,
  PackageCheck,
  ShieldAlert,
  Undo2,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDate, formatDateTime, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import {
  RETURN_DISPOSITION_LABELS,
  type ReturnDisposition,
} from "@/lib/validation/returns";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type SearchParams = Record<string, string | string[] | undefined>;

type LineRow = {
  id: string;
  description: string;
  sku: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  disposition: ReturnDisposition;
  condition: string | null;
  batchNumber: string;
  expiryDate: Date;
  batchStatus: string;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const DISPOSITION_TONE = {
  RESTOCK: "success",
  QUARANTINE: "warning",
  DISPOSE: "danger",
} as const;

async function ReturnDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requirePagePermission("sale:refund");

  const { id } = await params;
  const query = await searchParams;
  const created = first(query.created) === "1";

  const salesReturn = await prisma.salesReturn.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      status: true,
      reason: true,
      refundAmount: true,
      refundMethod: true,
      notes: true,
      createdAt: true,
      processedBy: { select: { name: true } },
      sale: {
        select: {
          id: true,
          number: true,
          status: true,
          total: true,
          balanceDue: true,
          customer: { select: { id: true, name: true, phone: true } },
        },
      },
      items: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          quantity: true,
          unitPrice: true,
          disposition: true,
          condition: true,
          batch: { select: { batchNumber: true, expiryDate: true, status: true } },
          saleItem: {
            select: {
              description: true,
              product: { select: { sku: true, unit: true } },
            },
          },
        },
      },
    },
  });

  if (!salesReturn) notFound();

  const refundPayments = await prisma.payment.findMany({
    where: {
      saleId: salesReturn.sale.id,
      direction: "OUT",
      notes: { contains: salesReturn.number },
    },
    select: { reference: true, method: true, amount: true },
  });

  const cashRefunded = refundPayments.reduce((sum, payment) => sum + toNumber(payment.amount), 0);
  const refundAmount = toNumber(salesReturn.refundAmount);
  const creditedToAccount = Math.max(0, refundAmount - cashRefunded);

  const rows: LineRow[] = salesReturn.items.map((item) => ({
    id: item.id,
    description: item.saleItem.description,
    sku: item.saleItem.product.sku,
    unit: item.saleItem.product.unit,
    quantity: toNumber(item.quantity),
    unitPrice: toNumber(item.unitPrice),
    disposition: item.disposition,
    condition: item.condition,
    batchNumber: item.batch.batchNumber,
    expiryDate: item.batch.expiryDate,
    batchStatus: item.batch.status,
  }));

  const restocked = rows.filter((row) => row.disposition === "RESTOCK").length;
  const quarantined = rows.filter((row) => row.disposition === "QUARANTINE").length;
  const disposed = rows.filter((row) => row.disposition === "DISPOSE").length;

  const columns: DataColumn<LineRow>[] = [
    {
      key: "item",
      header: "Item",
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-foreground">{row.description}</p>
          <p className="text-xs text-muted-foreground">
            {row.sku} · batch {row.batchNumber} · expires {formatDate(row.expiryDate)}
          </p>
          {row.condition ? (
            <p className="mt-0.5 text-xs text-muted-foreground">Condition: {row.condition}</p>
          ) : null}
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
      key: "unitPrice",
      header: "Unit refund",
      align: "right",
      hideBelow: "sm",
      cell: (row) => <span className="tabular text-sm">{formatMoney(row.unitPrice)}</span>,
    },
    {
      key: "disposition",
      header: "Disposition",
      align: "right",
      cell: (row) => (
        <StatusBadge
          status={row.disposition}
          label={RETURN_DISPOSITION_LABELS[row.disposition]}
          tone={DISPOSITION_TONE[row.disposition]}
        />
      ),
    },
    {
      key: "lineTotal",
      header: "Line refund",
      align: "right",
      cell: (row) => (
        <span className="tabular text-sm font-medium">
          {formatMoney(Math.round(row.quantity * row.unitPrice * 100) / 100)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Return ${salesReturn.number}`}
        description={`${salesReturn.sale.number} · ${formatDateTime(salesReturn.createdAt)} · ${salesReturn.sale.customer?.name ?? "Walk-in customer"}`}
        backHref="/returns"
        backLabel="Returns"
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href={`/sales/${salesReturn.sale.id}`} />}>
              <ClipboardList className="size-4" aria-hidden />
              View sale
            </Button>
            <Button size="sm" render={<Link href={`/returns/new?saleId=${salesReturn.sale.id}`} />}>
              <Undo2 className="size-4" aria-hidden />
              Return another line
            </Button>
          </>
        }
      />

      {created ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Return processed.</span>
          <span>
            {formatMoney(creditedToAccount)} credited to the account and {formatMoney(cashRefunded)}{" "}
            paid back. Stock movements were written for every restocked or quarantined line.
          </span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Refund value"
          value={formatMoney(refundAmount)}
          hint={`${rows.length} line${rows.length === 1 ? "" : "s"} returned`}
          icon={Banknote}
          tone="warning"
        />
        <StatCard
          label="Credited to account"
          value={formatMoney(creditedToAccount)}
          hint="Cleared against the sale balance"
          icon={CreditCard}
          tone={creditedToAccount > 0 ? "info" : "default"}
        />
        <StatCard
          label="Cash / MoMo back"
          value={formatMoney(cashRefunded)}
          hint={
            salesReturn.refundMethod
              ? `Via ${salesReturn.refundMethod.toLowerCase().replaceAll("_", " ")}`
              : "No money left the drawer"
          }
          icon={Banknote}
          tone={cashRefunded > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Quarantined"
          value={String(quarantined)}
          hint={`${restocked} restocked · ${disposed} disposed`}
          icon={quarantined > 0 ? ShieldAlert : PackageCheck}
          tone={quarantined > 0 ? "warning" : "success"}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        emptyTitle="No lines on this return"
        emptyDescription="This return has no recorded lines."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Return details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Reason</span>
              <span className="text-right">{salesReturn.reason}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Processed by</span>
              <span className="text-right">{salesReturn.processedBy.name}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Processed at</span>
              <span className="text-right">{formatDateTime(salesReturn.createdAt)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Status</span>
              <StatusBadge status={salesReturn.status} />
            </div>
            {salesReturn.notes ? (
              <div className="border-t border-border pt-2">
                <p className="text-xs text-muted-foreground">Notes</p>
                <p className="text-foreground">{salesReturn.notes}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Refund settlement</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Total refund</span>
              <span className="tabular">{formatMoney(refundAmount)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Credited to account</span>
              <span className="tabular">{formatMoney(creditedToAccount)}</span>
            </div>
            <div className="flex justify-between gap-3 border-t border-border pt-2">
              <span className="text-muted-foreground">Money paid out</span>
              <span className="tabular font-medium">{formatMoney(cashRefunded)}</span>
            </div>
            {refundPayments.length > 0 ? (
              <ul className="space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
                {refundPayments.map((payment) => (
                  <li key={payment.reference} className="flex justify-between gap-3">
                    <span className="font-mono">{payment.reference}</span>
                    <span>
                      {payment.method.toLowerCase().replaceAll("_", " ")} ·{" "}
                      {formatMoney(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                The whole refund was absorbed by the outstanding balance, so no payment left the
                till.
              </p>
            )}
            <div className="flex justify-between gap-3 border-t border-border pt-2">
              <span className="text-muted-foreground">Sale balance after return</span>
              <span className="tabular">{formatMoney(salesReturn.sale.balanceDue)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Sale status is now{" "}
              <span className="font-medium text-foreground">
                {salesReturn.sale.status.toLowerCase().replaceAll("_", " ")}
              </span>
              .
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function ReturnDetailPage({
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
      <ReturnDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
