import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PatientForm } from "../patient-form";

async function NewPatientContent() {
  await requirePagePermission("patient:write");

  const customers = await prisma.customer.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    take: 300,
    select: { id: true, name: true, phone: true },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="New patient"
        description="Register a patient before capturing a prescription."
        backHref="/patients"
        backLabel="Patients"
      />
      <PatientForm mode="create" customers={customers} />
    </div>
  );
}

export default function NewPatientPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <NewPatientContent />
    </Suspense>
  );
}
