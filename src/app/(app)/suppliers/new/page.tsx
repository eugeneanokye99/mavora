import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { SupplierForm } from "../supplier-form";

async function NewSupplierContent() {
  await requirePagePermission("supplier:write");

  const count = await prisma.supplier.count();
  const suggestedCode = `SUP-${String(count + 1).padStart(3, "0")}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title="New supplier"
        description="Add a manufacturer, distributor or wholesaler you buy stock from."
        backHref="/suppliers"
        backLabel="Suppliers"
      />
      <SupplierForm
        mode="create"
        supplier={{
          id: "",
          code: suggestedCode,
          name: "",
          contactName: "",
          phone: "",
          email: "",
          address: "",
          city: "",
          region: "",
          supplierType: "DISTRIBUTOR",
          paymentTermsDays: "30",
          tin: "",
          status: "ACTIVE",
          notes: "",
        }}
      />
    </div>
  );
}

export default function NewSupplierPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[46rem] w-full rounded-xl" />}>
      <NewSupplierContent />
    </Suspense>
  );
}
