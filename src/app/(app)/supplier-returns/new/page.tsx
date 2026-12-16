import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, PackageMinus } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SupplierReturnForm, type SupplierReturnBatch } from "./supplier-return-form";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function NewSupplierReturnContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("supplier_return:write");

  const query = await searchParams;
  const requestedSupplierId = first(query.supplierId) ?? "";

  const [suppliers, batches] = await Promise.all([
    prisma.supplier.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    prisma.stockBatch.findMany({
      where: { availableQty: { gt: 0 }, supplierId: { not: null } },
      orderBy: [{ product: { name: "asc" } }, { expiryDate: "asc" }],
      select: {
        id: true,
        batchNumber: true,
        availableQty: true,
        unitCost: true,
        expiryDate: true,
        supplierId: true,
        supplier: { select: { name: true } },
        location: { select: { name: true } },
        product: { select: { name: true, sku: true, unit: true } },
      },
    }),
  ]);

  const options: SupplierReturnBatch[] = batches.map((batch) => ({
    id: batch.id,
    supplierId: batch.supplierId ?? "",
    supplierName: batch.supplier?.name ?? "Unknown supplier",
    productName: batch.product.name,
    sku: batch.product.sku,
    batchNumber: batch.batchNumber,
    unit: batch.product.unit,
    availableQty: Number(batch.availableQty),
    unitCost: Number(batch.unitCost),
    expiryLabel: formatDate(batch.expiryDate),
    locationName: batch.location.name,
  }));

  const defaultSupplierId = suppliers.some((supplier) => supplier.id === requestedSupplierId)
    ? requestedSupplierId
    : undefined;

  const available = options.length > 0 && suppliers.length > 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="New supplier return"
        description="Record stock going back to a supplier. The draft does not change stock until it is completed."
        backHref="/supplier-returns"
        backLabel="Supplier returns"
      />

      {!available ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-warning" aria-hidden />
              Nothing can be returned yet
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              {suppliers.length === 0
                ? "No active suppliers are set up. Add a supplier before recording returns."
                : "No supplier-linked stock is on hand. Receive goods against a supplier first."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" render={<Link href="/suppliers" />}>
                Suppliers
              </Button>
              <Button variant="outline" size="sm" render={<Link href="/inventory/receive" />}>
                Receive stock
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <SupplierReturnForm
          suppliers={suppliers}
          batches={options}
          defaultSupplierId={defaultSupplierId}
        />
      )}

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <PackageMinus className="size-3.5" aria-hidden />
        Completed returns post a RETURN_OUT movement at the batch cost and revalue the product.
      </p>
    </div>
  );
}

export default function NewSupplierReturnPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <NewSupplierReturnContent searchParams={searchParams} />
    </Suspense>
  );
}
