import { Suspense } from "react";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { SupplierForm } from "../../supplier-form";

async function EditSupplierContent({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("supplier:write");
  const { id } = await params;

  const supplier = await prisma.supplier.findUnique({ where: { id } });

  if (!supplier) notFound();

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Edit ${supplier.name}`}
        description={`${supplier.code} · supplier record and trading terms.`}
        backHref={`/suppliers/${supplier.id}`}
        backLabel="Supplier"
      />
      <SupplierForm
        mode="edit"
        supplier={{
          id: supplier.id,
          code: supplier.code,
          name: supplier.name,
          contactName: supplier.contactName ?? "",
          phone: supplier.phone ?? "",
          email: supplier.email ?? "",
          address: supplier.address ?? "",
          city: supplier.city ?? "",
          region: supplier.region ?? "",
          supplierType: supplier.supplierType,
          paymentTermsDays: String(supplier.paymentTermsDays),
          tin: supplier.tin ?? "",
          status: supplier.status,
          notes: supplier.notes ?? "",
        }}
      />
    </div>
  );
}

export default function EditSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-[46rem] w-full rounded-xl" />}>
      <EditSupplierContent params={params} />
    </Suspense>
  );
}
