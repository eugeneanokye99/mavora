import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth-session";
import { nextDocumentNumber } from "@/lib/document-number";
import type {
  PatientAllergyInput,
  PatientInput,
  PrescriptionDecisionInput,
  PrescriptionInput,
} from "@/lib/validation/prescription";

/** Parses a `yyyy-mm-dd` form value as a UTC date (the database stores DATE). */
function dateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function startOfTodayUtc(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function fullName(patient: { firstName: string; lastName: string }): string {
  return `${patient.firstName} ${patient.lastName}`;
}

export type PatientResult = { id: string; reference: string; name: string };

/**
 * Allocates the next `PAT-0007` reference. The counter is caught up to the
 * highest reference already in the table, so seeded patients and manual
 * imports never collide with newly registered ones.
 */
async function nextPatientReference(tx: Prisma.TransactionClient): Promise<string> {
  await tx.$executeRaw`
    INSERT INTO "DocumentCounter" ("key", "prefix", "nextValue", "updatedAt")
    VALUES ('patient', 'PAT', 1, NOW())
    ON CONFLICT ("key") DO NOTHING
  `;

  await tx.$executeRaw`
    UPDATE "DocumentCounter"
    SET "nextValue" = GREATEST(
          "nextValue",
          COALESCE((
            SELECT MAX(SUBSTRING("reference" FROM 5)::int)
            FROM "Patient"
            WHERE "reference" ~ '^PAT-[0-9]+$'
          ), 0) + 1
        ),
        "updatedAt" = NOW()
    WHERE "key" = 'patient'
  `;

  const rows = await tx.$queryRaw<{ nextValue: number }[]>`
    UPDATE "DocumentCounter"
    SET "nextValue" = "nextValue" + 1, "updatedAt" = NOW()
    WHERE "key" = 'patient'
    RETURNING "nextValue"
  `;

  const counter = rows[0];
  if (!counter) {
    throw new ActionError("A patient reference could not be allocated. Try again.");
  }

  return `PAT-${String(counter.nextValue - 1).padStart(4, "0")}`;
}

async function resolveCustomerId(
  tx: Prisma.TransactionClient,
  customerId: string | undefined,
): Promise<string | null> {
  if (!customerId) return null;

  const customer = await tx.customer.findUnique({
    where: { id: customerId },
    select: { name: true, isActive: true },
  });

  if (!customer) throw new ActionError("That customer no longer exists.");
  if (!customer.isActive) {
    throw new ActionError(`${customer.name} is inactive. Reactivate the customer first.`);
  }

  return customerId;
}

export async function createPatient(
  input: PatientInput,
  actor: CurrentUser,
): Promise<PatientResult> {
  return prisma.$transaction(async (tx) => {
    const customerId = await resolveCustomerId(tx, input.customerId);
    const reference = await nextPatientReference(tx);

    const patient = await tx.patient.create({
      data: {
        reference,
        firstName: input.firstName,
        lastName: input.lastName,
        dateOfBirth: input.dateOfBirth ? dateOnly(input.dateOfBirth) : null,
        gender: input.gender,
        phone: input.phone ?? null,
        nhisNumber: input.nhisNumber ?? null,
        notes: input.notes ?? null,
        customerId,
      },
      select: { id: true, reference: true, firstName: true, lastName: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "patient.created",
      entityType: "Patient",
      entityId: patient.id,
      summary: `Registered patient ${fullName(patient)} (${patient.reference}).`,
      changes: { reference: patient.reference },
    });

    return { id: patient.id, reference: patient.reference, name: fullName(patient) };
  });
}

export async function updatePatient(
  id: string,
  input: PatientInput,
  actor: CurrentUser,
): Promise<PatientResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.patient.findUnique({
      where: { id },
      select: { reference: true, firstName: true, lastName: true },
    });

    if (!existing) throw new ActionError("That patient no longer exists.");

    const customerId = await resolveCustomerId(tx, input.customerId);

    const patient = await tx.patient.update({
      where: { id },
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        dateOfBirth: input.dateOfBirth ? dateOnly(input.dateOfBirth) : null,
        gender: input.gender,
        phone: input.phone ?? null,
        nhisNumber: input.nhisNumber ?? null,
        notes: input.notes ?? null,
        customerId,
      },
      select: { id: true, reference: true, firstName: true, lastName: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "patient.updated",
      entityType: "Patient",
      entityId: id,
      summary: `Updated patient ${fullName(patient)} (${patient.reference}).`,
      changes: {
        from: fullName(existing),
        to: fullName(patient),
        customerId: customerId ?? "none",
      },
    });

    return { id: patient.id, reference: patient.reference, name: fullName(patient) };
  });
}

export async function addPatientAllergy(
  input: PatientAllergyInput,
  actor: CurrentUser,
): Promise<{ patientId: string; allergen: string }> {
  return prisma.$transaction(async (tx) => {
    const patient = await tx.patient.findUnique({
      where: { id: input.patientId },
      select: { firstName: true, lastName: true },
    });

    if (!patient) throw new ActionError("That patient no longer exists.");

    await tx.patientAllergy.create({
      data: {
        patientId: input.patientId,
        allergen: input.allergen,
        reaction: input.reaction ?? null,
        severity: input.severity ?? null,
      },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "patient.allergy_added",
      entityType: "Patient",
      entityId: input.patientId,
      summary: `Recorded ${input.allergen} allergy for ${fullName(patient)}.`,
      changes: { allergen: input.allergen, severity: input.severity ?? "unspecified" },
    });

    return { patientId: input.patientId, allergen: input.allergen };
  });
}

export async function removePatientAllergy(
  allergyId: string,
  actor: CurrentUser,
): Promise<{ patientId: string; allergen: string }> {
  return prisma.$transaction(async (tx) => {
    const allergy = await tx.patientAllergy.findUnique({
      where: { id: allergyId },
      select: {
        allergen: true,
        patientId: true,
        patient: { select: { firstName: true, lastName: true } },
      },
    });

    if (!allergy) throw new ActionError("That allergy record no longer exists.");

    await tx.patientAllergy.delete({ where: { id: allergyId } });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "patient.allergy_removed",
      entityType: "Patient",
      entityId: allergy.patientId,
      summary: `Removed ${allergy.allergen} allergy from ${fullName(allergy.patient)}.`,
      changes: { allergen: allergy.allergen },
    });

    return { patientId: allergy.patientId, allergen: allergy.allergen };
  });
}

type ValidatedPatient = {
  id: string;
  customerId: string | null;
  firstName: string;
  lastName: string;
};

async function assertPrescribableProducts(
  tx: Prisma.TransactionClient,
  productIds: string[],
): Promise<void> {
  if (new Set(productIds).size !== productIds.length) {
    throw new ActionError("Each medicine can only appear once. Increase its quantity instead.");
  }

  const products = await tx.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, status: true },
  });

  if (products.length !== productIds.length) {
    throw new ActionError("One of the selected medicines no longer exists.");
  }

  for (const product of products) {
    if (product.status !== "ACTIVE") {
      throw new ActionError(`${product.name} is not active and cannot be prescribed.`);
    }
  }
}

function assertIssuedAt(issuedAt: Date): void {
  const today = startOfTodayUtc();
  if (issuedAt > today) {
    throw new ActionError("The prescription date cannot be in the future.");
  }
}

export type PrescriptionResult = { id: string; reference: string };

export async function createPrescription(
  input: PrescriptionInput,
  actor: CurrentUser,
): Promise<PrescriptionResult> {
  const issuedAt = dateOnly(input.issuedAt);
  if (Number.isNaN(issuedAt.getTime())) {
    throw new ActionError("The prescription date is not valid.");
  }
  assertIssuedAt(issuedAt);

  return prisma.$transaction(async (tx) => {
    const patient: ValidatedPatient | null = await tx.patient.findUnique({
      where: { id: input.patientId },
      select: { id: true, customerId: true, firstName: true, lastName: true },
    });

    if (!patient) throw new ActionError("Choose an existing patient.");

    await assertPrescribableProducts(
      tx,
      input.items.map((item) => item.productId),
    );

    const reference = await nextDocumentNumber(tx, "prescription", "RX");

    const prescription = await tx.prescription.create({
      data: {
        reference,
        patientId: patient.id,
        customerId: patient.customerId,
        prescriberName: input.prescriberName,
        prescriberQualification: input.prescriberQualification ?? null,
        prescriberRegistration: input.prescriberRegistration ?? null,
        prescriberContact: input.prescriberContact ?? null,
        issuedAt,
        status: "RECEIVED",
        notes: input.notes ?? null,
        createdById: actor.id,
        items: {
          create: input.items.map((item) => ({
            productId: item.productId,
            dosageInstructions: item.dosageInstructions,
            quantityPrescribed: item.quantityPrescribed.toFixed(3),
            durationDays: item.durationDays ?? null,
            refillsAllowed: item.refillsAllowed,
          })),
        },
      },
      select: { id: true, reference: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "prescription.created",
      entityType: "Prescription",
      entityId: prescription.id,
      summary: `Captured prescription ${prescription.reference} for ${fullName(patient)} with ${input.items.length} medicine${input.items.length === 1 ? "" : "s"}.`,
      changes: {
        reference: prescription.reference,
        prescriber: input.prescriberName,
        items: input.items.length,
      },
    });

    return prescription;
  });
}

export async function updatePrescription(
  id: string,
  input: PrescriptionInput,
  actor: CurrentUser,
): Promise<PrescriptionResult> {
  const issuedAt = dateOnly(input.issuedAt);
  if (Number.isNaN(issuedAt.getTime())) {
    throw new ActionError("The prescription date is not valid.");
  }
  assertIssuedAt(issuedAt);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.prescription.findUnique({
      where: { id },
      select: {
        reference: true,
        status: true,
        _count: { select: { dispensing: true } },
      },
    });

    if (!existing) throw new ActionError("That prescription no longer exists.");
    if (existing.status !== "RECEIVED") {
      throw new ActionError("Only prescriptions that have not been verified can be edited.");
    }
    if (existing._count.dispensing > 0) {
      throw new ActionError("This prescription has already been dispensed and cannot be edited.");
    }

    const patient: ValidatedPatient | null = await tx.patient.findUnique({
      where: { id: input.patientId },
      select: { id: true, customerId: true, firstName: true, lastName: true },
    });

    if (!patient) throw new ActionError("Choose an existing patient.");

    await assertPrescribableProducts(
      tx,
      input.items.map((item) => item.productId),
    );

    await tx.prescription.update({
      where: { id },
      data: {
        patientId: patient.id,
        customerId: patient.customerId,
        prescriberName: input.prescriberName,
        prescriberQualification: input.prescriberQualification ?? null,
        prescriberRegistration: input.prescriberRegistration ?? null,
        prescriberContact: input.prescriberContact ?? null,
        issuedAt,
        notes: input.notes ?? null,
        items: {
          deleteMany: {},
          create: input.items.map((item) => ({
            productId: item.productId,
            dosageInstructions: item.dosageInstructions,
            quantityPrescribed: item.quantityPrescribed.toFixed(3),
            durationDays: item.durationDays ?? null,
            refillsAllowed: item.refillsAllowed,
          })),
        },
      },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "prescription.updated",
      entityType: "Prescription",
      entityId: id,
      summary: `Updated prescription ${existing.reference} for ${fullName(patient)}.`,
      changes: { items: input.items.length },
    });

    return { id, reference: existing.reference };
  });
}

export async function verifyPrescription(
  id: string,
  actor: CurrentUser,
): Promise<{ reference: string }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.prescription.findUnique({
      where: { id },
      select: { reference: true, status: true, verifiedAt: true },
    });

    if (!existing) throw new ActionError("That prescription no longer exists.");
    // A pharmacist can still verify a prescription that was partly dispensed
    // before verification (allowed for non-controlled lines), so the remaining
    // controlled items are not locked out of the workflow.
    if (existing.verifiedAt) {
      throw new ActionError(`Prescription ${existing.reference} has already been verified.`);
    }
    if (!["RECEIVED", "PARTIALLY_DISPENSED"].includes(existing.status)) {
      throw new ActionError(
        `Prescription ${existing.reference} is ${existing.status.toLowerCase().replaceAll("_", " ")} and cannot be verified.`,
      );
    }

    const nextStatus =
      existing.status === "PARTIALLY_DISPENSED" ? "PARTIALLY_DISPENSED" : "VERIFIED";

    await tx.prescription.update({
      where: { id },
      data: { status: nextStatus, verifiedById: actor.id, verifiedAt: new Date() },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "prescription.verified",
      entityType: "Prescription",
      entityId: id,
      summary: `Verified prescription ${existing.reference}.`,
      changes: { from: existing.status, to: nextStatus },
    });

    return { reference: existing.reference };
  });
}

async function closePrescription(
  input: PrescriptionDecisionInput,
  actor: CurrentUser,
  outcome: "REJECTED" | "CANCELLED",
): Promise<{ reference: string }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.prescription.findUnique({
      where: { id: input.prescriptionId },
      select: {
        reference: true,
        status: true,
        notes: true,
        _count: { select: { dispensing: true, sales: true } },
      },
    });

    if (!existing) throw new ActionError("That prescription no longer exists.");

    if (outcome === "REJECTED" && existing.status !== "RECEIVED") {
      throw new ActionError(
        `Prescription ${existing.reference} is ${existing.status.toLowerCase().replaceAll("_", " ")} and cannot be rejected.`,
      );
    }

    if (outcome === "CANCELLED") {
      if (!["RECEIVED", "VERIFIED"].includes(existing.status)) {
        throw new ActionError(
          `Prescription ${existing.reference} is ${existing.status.toLowerCase().replaceAll("_", " ")} and cannot be cancelled.`,
        );
      }
      if (existing._count.dispensing > 0 || existing._count.sales > 0) {
        throw new ActionError(
          "This prescription has already been dispensed and cannot be cancelled.",
        );
      }
    }

    const stamp = outcome === "REJECTED" ? "Rejected" : "Cancelled";
    const note = `[${stamp} by ${actor.name}] ${input.reason}`;

    await tx.prescription.update({
      where: { id: input.prescriptionId },
      data: {
        status: outcome,
        notes: existing.notes ? `${existing.notes}\n${note}` : note,
      },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: outcome === "REJECTED" ? "prescription.rejected" : "prescription.cancelled",
      entityType: "Prescription",
      entityId: input.prescriptionId,
      summary: `${outcome === "REJECTED" ? "Rejected" : "Cancelled"} prescription ${existing.reference}: ${input.reason}`,
      changes: { from: existing.status, to: outcome, reason: input.reason },
    });

    return { reference: existing.reference };
  });
}

export async function rejectPrescription(
  input: PrescriptionDecisionInput,
  actor: CurrentUser,
): Promise<{ reference: string }> {
  return closePrescription(input, actor, "REJECTED");
}

export async function cancelPrescription(
  input: PrescriptionDecisionInput,
  actor: CurrentUser,
): Promise<{ reference: string }> {
  return closePrescription(input, actor, "CANCELLED");
}
