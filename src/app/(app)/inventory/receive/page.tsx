import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ReceiveStockForm } from "./receive-stock-form";

type SearchParams = Record<string, string | string[] | undefined>;

async function ReceiveStockContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("inventory:receive");
  const params = await searchParams;
  const requested =
    typeof params.product === "string"
      ? params.product
      : Array.isArray(params.product)
        ? params.product[0]
        : undefined;

  const [products, locations] = await Promise.all([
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
    prisma.stockLocation.findMany({
      where: { isActive: true },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: { id: true, name: true, isSellable: true },
    }),
  ]);

  const stockRows = products.length
    ? await prisma.stockBatch.groupBy({
        by: ["productId"],
        where: {
          productId: { in: products.map((product) => product.id) },
          status: "ACTIVE",
          availableQty: { gt: 0 },
          expiryDate: { gt: new Date() },
        },
        _sum: { availableQty: true },
      })
    : [];

  const stockByProduct = new Map(stockRows.map((row) => [row.productId, toNumber(row._sum.availableQty)]));

  const options = products.map((product) => ({
    id: product.id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    sellingPrice: product.sellingPrice.toString(),
    purchasePrice: product.purchasePrice.toString(),
    stock: stockByProduct.get(product.id) ?? 0,
  }));

  const initialProductId =
    requested && options.some((option) => option.id === requested) ? requested : undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Receive stock"
        description="Record a delivery against a product, batch and location."
        backHref="/inventory"
        backLabel="Inventory"
      />
      <ReceiveStockForm products={options} locations={locations} initialProductId={initialProductId} />
    </div>
  );
}

export default function ReceiveStockPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full rounded-xl" />}>
      <ReceiveStockContent searchParams={searchParams} />
    </Suspense>
  );
}
