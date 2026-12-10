import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { ProductForm } from "../product-form";
import { createProduct } from "../actions";
import { Skeleton } from "@/components/ui/skeleton";

async function NewProductContent() {
  await requirePagePermission("product:write");

  const [categories, manufacturers] = await Promise.all([
    prisma.productCategory.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.manufacturer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="New product"
        description="Add a product to the catalogue. Stock is received separately against a batch."
        backHref="/products"
        backLabel="Products"
      />
      <ProductForm
        action={createProduct}
        categories={categories}
        manufacturers={manufacturers}
        submitLabel="Create product"
        cancelHref="/products"
      />
    </div>
  );
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <NewProductContent />
    </Suspense>
  );
}
