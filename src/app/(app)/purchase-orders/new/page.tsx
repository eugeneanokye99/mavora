import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PurchaseOrderForm } from "../purchase-order-form";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function isoToday() {
  return new Date().toISOString().slice(0, 10);
}

async function NewPurchaseOrderContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("purchase_order:write");
  const query = await searchParams;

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

  const requested = first(query.supplier);
  const supplierId = requested && suppliers.some((entry) => entry.id === requested) ? requested : "";

  return (
    <div className="space-y-5">
      <PageHeader
        title="New purchase order"
        description="Build a draft order, then submit it for approval."
        backHref="/purchase-orders"
        backLabel="Purchase orders"
      />
      <PurchaseOrderForm
        mode="create"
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
          supplierId,
          orderDate: isoToday(),
          expectedDate: "",
          notes: "",
          lines: [],
        }}
      />
    </div>
  );
}

export default function NewPurchaseOrderPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-[46rem] w-full rounded-xl" />}>
      <NewPurchaseOrderContent searchParams={searchParams} />
    </Suspense>
  );
}
