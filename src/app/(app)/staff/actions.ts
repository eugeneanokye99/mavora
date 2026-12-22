"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import { createStaff, resetStaffPassword, setStaffActive, updateStaff } from "@/lib/services/admin";
import { passwordResetSchema, staffSchema, staffUpdateSchema } from "@/lib/validation/admin";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function readRoleIds(formData: FormData): string[] {
  return formData.getAll("roleIds").map((v) => String(v)).filter(Boolean);
}

export async function createStaffAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "user:manage",
    async (user) => {
      const values = readForm(formData);
      const input = staffSchema.parse({ ...values, roleIds: readRoleIds(formData), isActive: values.isActive !== "false" });
      const staff = await createStaff(input, user);
      revalidatePath("/staff");
      revalidatePath("/audit");
      redirect(`/staff/${staff.id}?created=1`);
    },
    formData,
  );
}

export async function updateStaffAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "user:manage",
    async (user) => {
      const values = readForm(formData);
      const id = String(values.id ?? "");
      if (!id) throw new ActionError("Missing staff identifier.");
      const input = staffUpdateSchema.parse({ ...values, id, roleIds: readRoleIds(formData), isActive: values.isActive === "on" || values.isActive === "true" });
      const staff = await updateStaff(input, user);
      revalidatePath("/staff");
      revalidatePath(`/staff/${staff.id}`);
      revalidatePath("/audit");
      redirect(`/staff/${staff.id}?updated=1`);
    },
    formData,
  );
}

export async function resetPasswordAction(formData: FormData): Promise<void> {
  await runAction(
    "user:manage",
    async (user) => {
      const values = readForm(formData);
      const input = passwordResetSchema.parse({ userId: String(values.userId ?? ""), password: String(values.password ?? "") });
      const staff = await resetStaffPassword(input, user);
      revalidatePath(`/staff/${staff.id}`);
      revalidatePath("/audit");
      redirect(`/staff/${staff.id}?password=1`);
    },
    formData,
  );
}

export async function setStaffActiveAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "user:manage",
    async (user) => {
      const userId = String(formData.get("userId") ?? "");
      const isActive = String(formData.get("isActive") ?? "") === "true";
      if (!userId) throw new ActionError("Missing staff identifier.");
      const staff = await setStaffActive(userId, isActive, user);
      revalidatePath("/staff");
      revalidatePath(`/staff/${staff.id}`);
      revalidatePath("/audit");
      redirect(`/staff/${staff.id}?status=1`);
    },
    formData,
  );
}
