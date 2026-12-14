"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import {
  cancelPrescription,
  createPrescription,
  rejectPrescription,
  updatePrescription,
  verifyPrescription,
} from "@/lib/services/prescriptions";
import {
  prescriptionDecisionSchema,
  prescriptionSchema,
} from "@/lib/validation/prescription";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function readJsonArray(formData: FormData, key: string, message: string): unknown[] {
  const raw = formData.get(key);

  if (typeof raw !== "string" || !raw.trim()) {
    throw new ActionError(message);
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    throw new ActionError(message);
  }
}

function readPrescriptionForm(formData: FormData) {
  const values = readForm(formData);
  delete values.items;

  return prescriptionSchema.parse({
    ...values,
    items: readJsonArray(formData, "items", "Add at least one prescribed medicine."),
  });
}

export async function createPrescriptionAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "prescription:create",
    async (user) => {
      const input = readPrescriptionForm(formData);
      const prescription = await createPrescription(input, user);

      revalidatePath("/prescriptions");
      revalidatePath(`/patients/${input.patientId}`);
      redirect(`/prescriptions/${prescription.id}?created=1`);
    },
    formData,
  );
}

export async function updatePrescriptionAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "prescription:create",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing prescription identifier.");

      const input = readPrescriptionForm(formData);
      const prescription = await updatePrescription(id, input, user);

      revalidatePath("/prescriptions");
      revalidatePath(`/prescriptions/${id}`);
      revalidatePath(`/patients/${input.patientId}`);
      redirect(`/prescriptions/${prescription.id}?updated=1`);
    },
    formData,
  );
}

export async function verifyPrescriptionAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "prescription:verify",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing prescription identifier.");

      const result = await verifyPrescription(id, user);

      revalidatePath("/prescriptions");
      revalidatePath(`/prescriptions/${id}`);

      return { ok: true, message: `Prescription ${result.reference} verified.` };
    },
    formData,
  );
}

export async function rejectPrescriptionAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "prescription:verify",
    async (user) => {
      const input = prescriptionDecisionSchema.parse(readForm(formData));
      await rejectPrescription(input, user);

      revalidatePath("/prescriptions");
      revalidatePath(`/prescriptions/${input.prescriptionId}`);
      redirect(`/prescriptions/${input.prescriptionId}?rejected=1`);
    },
    formData,
  );
}

export async function cancelPrescriptionAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "prescription:verify",
    async (user) => {
      const input = prescriptionDecisionSchema.parse(readForm(formData));
      await cancelPrescription(input, user);

      revalidatePath("/prescriptions");
      revalidatePath(`/prescriptions/${input.prescriptionId}`);
      redirect(`/prescriptions/${input.prescriptionId}?cancelled=1`);
    },
    formData,
  );
}
