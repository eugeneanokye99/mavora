import { Suspense } from "react";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { ProductForm } from "../../product-form";
import { updateProduct } from "../../actions";
import { Skeleton } from "@/components/ui/skeleton";

async function EditProductContent({ id }: { id: string }) {
  await requirePagePermission("product:write");

  const [product, categories, manufacturers] = await Promise.all([
    prisma.product.findUnique({
      where: { id },
      include: { barcodes: { where: { isPrimary: true }, take: 1 } },
    }),
    prisma.productCategory.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.manufacturer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  if (!product) notFound();

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Edit ${product.name}`}
        description="Changes to pricing apply to new sales; completed sales keep their original prices."
        backHref={`/products/${product.id}`}
        backLabel={product.name}
      />
      <ProductForm
        action={updateProduct}
        categories={categories}
        manufacturers={manufacturers}
        submitLabel="Save changes"
        cancelHref={`/products/${product.id}`}
        initial={{
          id: product.id,
          name: product.name,
          sku: product.sku,
          genericName: product.genericName,
          brandName: product.brandName,
          description: product.description,
          categoryId: product.categoryId,
          manufacturerId: product.manufacturerId,
          productType: product.productType,
          prescriptionClass: product.prescriptionClass,
          strength: product.strength,
          dosageForm: product.dosageForm,
          route: product.route,
          unit: product.unit,
          packSize: product.packSize,
          storageCondition: product.storageCondition,
          reorderLevel: product.reorderLevel.toString(),
          sellingPrice: product.sellingPrice.toString(),
          purchasePrice: product.purchasePrice.toString(),
          registrationNumber: product.registrationNumber,
          registrationStatus: product.registrationStatus,
          registrationExpiry: product.registrationExpiry,
          barcode: product.barcodes[0]?.barcode ?? null,
          status: product.status,
        }}
      />
    </div>
  );
}

async function EditProductRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditProductContent id={id} />;
}

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <EditProductRoute params={params} />
    </Suspense>
  );
}
