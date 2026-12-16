import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, Search, Undo2 } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ReturnForm, type ReturnFormLine } from "./return-form";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000;
}

async function NewReturnContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("sale:refund");

  const query = await searchParams;
  const saleId = (first(query.saleId) ?? "").trim();
  const number = (first(query.number) ?? "").trim();
  const notFoundLookup = first(query.missing) === "1";

  const sale =
    saleId || number
      ? await prisma.sale.findFirst({
          where: saleId
            ? { id: saleId }
            : { number: { equals: number, mode: "insensitive" } },
          select: {
            id: true,
            number: true,
            status: true,
            soldAt: true,
            total: true,
            balanceDue: true,
            customer: { select: { id: true, name: true } },
            items: {
              orderBy: { id: "asc" },
              select: {
                id: true,
                description: true,
                quantity: true,
                unitPrice: true,
                lineTotal: true,
                product: { select: { sku: true, unit: true } },
                returnItems: { select: { quantity: true } },
              },
            },
            returns: { select: { id: true, number: true, refundAmount: true } },
          },
        })
      : null;

  const lookup = (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle className="flex items-center gap-2">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          Find the original sale
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Enter the receipt number (for example SAL-2026-000001). Returns must be traced back to the
          exact batch that was sold.
        </p>
      </CardHeader>
      <CardContent>
        <form method="get" action="/returns/new" className="flex flex-col gap-2 sm:flex-row">
          <Input
            name="number"
            defaultValue={number}
            placeholder="Receipt number"
            className="h-9 sm:max-w-xs"
            aria-label="Receipt number"
            required
          />
          <Button type="submit" size="sm">
            <Search className="size-4" aria-hidden />
            Find sale
          </Button>
        </form>

        {notFoundLookup || ((saleId || number) && !sale) ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/15 px-3 py-2 text-sm text-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              No sale matches that receipt number. Check the number on the customer&apos;s copy and
              try again.
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );

  if (!sale) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <PageHeader
          title="New customer return"
          description="Start with the sale the goods came from. The form then shows every line that can still be returned."
          backHref="/returns"
          backLabel="Returns"
        />
        {lookup}
      </div>
    );
  }

  const lines: ReturnFormLine[] = sale.items.flatMap((item) => {
    const sold = round3(Number(item.quantity));
    const returned = round3(
      item.returnItems.reduce((sum, entry) => sum + Number(entry.quantity), 0),
    );
    const remaining = round3(sold - returned);

    if (remaining <= 0.0005) return [];

    return [
      {
        saleItemId: item.id,
        description: item.description,
        sku: item.product.sku,
        unit: item.product.unit,
        sold,
        returned,
        remaining,
        unitRefund: sold > 0 ? Number(item.lineTotal) / sold : Number(item.unitPrice),
      },
    ];
  });

  const canReturn = sale.status !== "VOIDED" && lines.length > 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="New customer return"
        description={`${sale.number} · ${formatDateTime(sale.soldAt)} · ${sale.customer?.name ?? "Walk-in customer"}`}
        backHref={`/sales/${sale.id}`}
        backLabel="Sale"
        actions={
          <Button variant="outline" size="sm" render={<Link href="/returns" />}>
            <Undo2 className="size-4" aria-hidden />
            All returns
          </Button>
        }
      />

      {sale.status === "VOIDED" ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>This sale was voided, so it cannot be returned or refunded.</p>
        </div>
      ) : null}

      {sale.status !== "VOIDED" && lines.length === 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/15 px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Every line on this sale has already been returned.</p>
        </div>
      ) : null}

      {canReturn ? (
        <>
          {sale.returns.length > 0 ? (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Previous returns on this sale:{" "}
              {sale.returns
                .map((entry) => `${entry.number} (${formatMoney(entry.refundAmount)})`)
                .join(", ")}
              . Sale total {formatMoney(sale.total)} · outstanding {formatMoney(sale.balanceDue)}.
            </div>
          ) : null}
          <ReturnForm
            saleId={sale.id}
            saleNumber={sale.number}
            customerName={sale.customer?.name ?? "Walk-in customer"}
            balanceDue={Number(sale.balanceDue)}
            lines={lines}
          />
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Nothing to return</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              This receipt is fully returned. Check the sale history if the customer is asking
              about a different purchase.
            </p>
            <Button variant="outline" size="sm" render={<Link href="/returns/new" />}>
              Look up another sale
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function NewReturnPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <NewReturnContent searchParams={searchParams} />
    </Suspense>
  );
}
