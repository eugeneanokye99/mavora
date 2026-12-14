import { Suspense } from "react";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CustomerForm } from "../../customer-form";

async function EditCustomerContent({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("customer:write");
  const { id } = await params;

  const customer = await prisma.customer.findUnique({ where: { id } });

  if (!customer) notFound();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Edit customer"
        description={`${customer.name} · ${customer.number}`}
        backHref={`/customers/${customer.id}`}
        backLabel="Customer"
      />
      <CustomerForm
        mode="edit"
        customer={{
          id: customer.id,
          number: customer.number,
          name: customer.name,
          phone: customer.phone ?? "",
          email: customer.email ?? "",
          address: customer.address ?? "",
          category: customer.category,
          creditLimit: customer.creditLimit.toString(),
          nhisNumber: customer.nhisNumber ?? "",
          notes: customer.notes ?? "",
        }}
      />
    </div>
  );
}

export default function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <EditCustomerContent params={params} />
    </Suspense>
  );
}
