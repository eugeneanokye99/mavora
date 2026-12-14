import { Suspense } from "react";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PatientForm } from "../../patient-form";

async function EditPatientContent({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("patient:write");
  const { id } = await params;

  const [patient, customers] = await Promise.all([
    prisma.patient.findUnique({ where: { id } }),
    prisma.customer.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      take: 300,
      select: { id: true, name: true, phone: true },
    }),
  ]);

  if (!patient) notFound();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Edit patient"
        description={`${patient.firstName} ${patient.lastName} · ${patient.reference}`}
        backHref={`/patients/${patient.id}`}
        backLabel="Patient"
      />
      <PatientForm
        mode="edit"
        customers={customers}
        patient={{
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          dateOfBirth: patient.dateOfBirth
            ? patient.dateOfBirth.toISOString().slice(0, 10)
            : "",
          gender: patient.gender,
          phone: patient.phone ?? "",
          nhisNumber: patient.nhisNumber ?? "",
          customerId: patient.customerId ?? "",
          notes: patient.notes ?? "",
        }}
      />
    </div>
  );
}

export default function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <EditPatientContent params={params} />
    </Suspense>
  );
}
