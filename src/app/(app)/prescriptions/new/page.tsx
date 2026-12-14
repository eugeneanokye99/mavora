import { Suspense } from "react";

import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PrescriptionForm } from "../prescription-form";
import { loadPatientOptions, loadProductOptions } from "../data";

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function NewPrescriptionContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePagePermission("prescription:create");

  const query = await searchParams;
  const requestedPatient = first(query.patient) ?? "";

  const [patients, products] = await Promise.all([
    loadPatientOptions(),
    loadProductOptions(),
  ]);

  const patientId = patients.some((patient) => patient.id === requestedPatient)
    ? requestedPatient
    : "";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Capture prescription"
        description="Record the prescriber, patient and prescribed medicines. The prescription starts as received."
        backHref="/prescriptions"
        backLabel="Prescriptions"
      />
      <PrescriptionForm
        mode="create"
        patients={patients}
        products={products}
        defaults={{
          patientId,
          prescriberName: "",
          prescriberQualification: "",
          prescriberRegistration: "",
          prescriberContact: "",
          issuedAt: today(),
          notes: "",
          lines: [],
        }}
      />
    </div>
  );
}

export default function NewPrescriptionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-[30rem] w-full rounded-xl" />
        </div>
      }
    >
      <NewPrescriptionContent searchParams={searchParams} />
    </Suspense>
  );
}
