import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PurchaseOrderForm } from "../../purchase-order-form";

async function EditPurchaseOrderContent({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("purchase_order:write");
  const { id } = await params;

  const order = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      items: { orderBy: { id: "asc" } },
    },
  });

  if (!order) notFound();
  if (order.status !== "DRAFT") {
    redirect(`/purchase-orders/${order.id}`);
  }

  const [suppliers, products] = await Promise.all([
    prisma.supplier.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, paymentTermsDays: true },
    }),
    prisma.product.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        sku: true,
        unit: true,
        sellingPrice: true,
        purchasePrice: true,
      },
    }),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Edit ${order.number}`}
        description="Draft orders can be changed until they are submitted for approval."
        backHref={`/purchase-orders/${order.id}`}
        backLabel="Purchase order"
      />
      <PurchaseOrderForm
        mode="edit"
        orderId={order.id}
        suppliers={suppliers}
        products={products.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.sku,
          unit: product.unit,
          sellingPrice: product.sellingPrice.toString(),
          purchasePrice: product.purchasePrice.toString(),
        }))}
        defaults={{
          supplierId: order.supplierId,
          orderDate: order.orderDate.toISOString().slice(0, 10),
          expectedDate: order.expectedDate
            ? order.expectedDate.toISOString().slice(0, 10)
            : "",
          notes: order.notes ?? "",
          lines: order.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity.toString(),
            unitCost: item.unitCost.toString(),
          })),
        }}
      />
    </div>
  );
}

export default function EditPurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-[46rem] w-full rounded-xl" />}>
      <EditPurchaseOrderContent params={params} />
    </Suspense>
  );
}
