import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PrescriptionForm } from "../../prescription-form";
import { loadPatientOptions, loadProductOptions } from "../../data";

async function EditPrescriptionContent({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("prescription:create");
  const { id } = await params;

  const prescription = await prisma.prescription.findUnique({
    where: { id },
    include: {
      items: { orderBy: { id: "asc" } },
      _count: { select: { dispensing: true } },
    },
  });

  if (!prescription) notFound();

  // Once a pharmacist has verified or started dispensing, the prescription is
  // a clinical record and can no longer be rewritten.
  if (prescription.status !== "RECEIVED" || prescription._count.dispensing > 0) {
    redirect(`/prescriptions/${prescription.id}`);
  }

  const [patients, products] = await Promise.all([
    loadPatientOptions(),
    loadProductOptions(),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Edit ${prescription.reference}`}
        description="Only prescriptions that have not been verified can be edited."
        backHref={`/prescriptions/${prescription.id}`}
        backLabel="Prescription"
      />
      <PrescriptionForm
        mode="edit"
        prescriptionId={prescription.id}
        patients={patients}
        products={products}
        defaults={{
          patientId: prescription.patientId,
          prescriberName: prescription.prescriberName,
          prescriberQualification: prescription.prescriberQualification ?? "",
          prescriberRegistration: prescription.prescriberRegistration ?? "",
          prescriberContact: prescription.prescriberContact ?? "",
          issuedAt: prescription.issuedAt.toISOString().slice(0, 10),
          notes: prescription.notes ?? "",
          lines: prescription.items.map((item) => ({
            productId: item.productId,
            dosageInstructions: item.dosageInstructions,
            quantity: item.quantityPrescribed.toString(),
            durationDays: item.durationDays ? String(item.durationDays) : "",
            refillsAllowed: String(item.refillsAllowed),
          })),
        }}
      />
    </div>
  );
}

export default function EditPrescriptionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-[30rem] w-full rounded-xl" />
        </div>
      }
    >
      <EditPrescriptionContent params={params} />
    </Suspense>
  );
}
