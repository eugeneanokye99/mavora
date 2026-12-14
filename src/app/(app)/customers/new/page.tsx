import { Suspense } from "react";

import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CustomerForm } from "../customer-form";

async function NewCustomerContent() {
  await requirePagePermission("customer:write");

  return (
    <div className="space-y-4">
      <PageHeader
        title="New customer"
        description="Register a buyer to keep contact details and a credit account."
        backHref="/customers"
        backLabel="Customers"
      />
      <CustomerForm mode="create" />
    </div>
  );
}

export default function NewCustomerPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <NewCustomerContent />
    </Suspense>
  );
}
