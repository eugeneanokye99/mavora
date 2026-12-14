"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import {
  addPatientAllergy,
  createPatient,
  removePatientAllergy,
  updatePatient,
} from "@/lib/services/prescriptions";
import { patientAllergySchema, patientSchema } from "@/lib/validation/prescription";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function createPatientAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "patient:write",
    async (user) => {
      const input = patientSchema.parse(readForm(formData));
      const patient = await createPatient(input, user);

      revalidatePath("/patients");
      redirect(`/patients/${patient.id}?created=1`);
    },
    formData,
  );
}

export async function updatePatientAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "patient:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing patient identifier.");

      const input = patientSchema.parse(readForm(formData));
      const patient = await updatePatient(id, input, user);

      revalidatePath("/patients");
      revalidatePath(`/patients/${id}`);
      redirect(`/patients/${patient.id}?updated=1`);
    },
    formData,
  );
}

export async function addPatientAllergyAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "patient:write",
    async (user) => {
      const input = patientAllergySchema.parse(readForm(formData));
      const result = await addPatientAllergy(input, user);

      revalidatePath("/patients");
      revalidatePath(`/patients/${result.patientId}`);
      return { ok: true, message: `${result.allergen} allergy recorded.` };
    },
    formData,
  );
}

export async function removePatientAllergyAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "patient:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing allergy identifier.");

      const result = await removePatientAllergy(id, user);

      revalidatePath("/patients");
      revalidatePath(`/patients/${result.patientId}`);
      return { ok: true, message: `${result.allergen} allergy removed.` };
    },
    formData,
  );
}
