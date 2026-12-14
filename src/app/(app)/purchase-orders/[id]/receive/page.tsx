import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PackageCheck } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ReceiveGoodsForm } from "./receive-goods-form";

async function ReceiveGoodsContent({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("goods_receipt:write");
  const { id } = await params;

  const order = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: {
        select: { name: true, code: true, status: true, paymentTermsDays: true },
      },
      items: {
        orderBy: { id: "asc" },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              unit: true,
              sellingPrice: true,
            },
          },
        },
      },
    },
  });

  if (!order) notFound();

  if (order.status !== "APPROVED" && order.status !== "PARTIALLY_RECEIVED") {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Receive goods"
          description={order.number}
          backHref={`/purchase-orders/${order.id}`}
          backLabel="Purchase order"
        />
        <Card>
          <CardHeader>
            <CardTitle>This order cannot receive goods</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              Only approved orders can be received. This order is currently{" "}
              <span className="font-medium text-foreground">
                {order.status.toLowerCase().replaceAll("_", " ")}
              </span>
              .
            </p>
            <Button variant="outline" size="sm" render={<Link href={`/purchase-orders/${order.id}`} />}>
              Back to the order
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const locations = await prisma.stockLocation.findMany({
    where: { isActive: true },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    select: { id: true, name: true, isSellable: true, isDefault: true },
  });

  const lines = order.items
    .map((item) => {
      const remaining = Math.max(
        0,
        toNumber(item.quantity) - toNumber(item.receivedQuantity),
      );

      return {
        purchaseOrderItemId: item.id,
        productId: item.product.id,
        productName: item.product.name,
        sku: item.product.sku,
        unit: item.product.unit,
        ordered: toNumber(item.quantity),
        received: toNumber(item.receivedQuantity),
        remaining,
        unitCost: item.unitCost.toString(),
        sellingPrice: item.product.sellingPrice.toString(),
      };
    })
    .filter((line) => line.remaining > 0);

  const defaultLocationId =
    locations.find((location) => location.isDefault)?.id ?? locations[0]?.id ?? "";

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Receive goods"
        description={`${order.number} · ${order.supplier.name}`}
        backHref={`/purchase-orders/${order.id}`}
        backLabel="Purchase order"
      />

      {lines.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackageCheck className="size-4 text-success" aria-hidden />
              Everything has been received
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>There are no outstanding quantities on this order.</p>
            <Button variant="outline" size="sm" render={<Link href={`/purchase-orders/${order.id}`} />}>
              Back to the order
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ReceiveGoodsForm
          orderId={order.id}
          orderNumber={order.number}
          supplierName={order.supplier.name}
          paymentTermsDays={order.supplier.paymentTermsDays}
          lines={lines}
          locations={locations}
          defaultLocationId={defaultLocationId}
          invoiceToday={today}
        />
      )}
    </div>
  );
}

export default function ReceiveGoodsPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-[46rem] w-full rounded-xl" />}>
      <ReceiveGoodsContent params={params} />
    </Suspense>
  );
}
