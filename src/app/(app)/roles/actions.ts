"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction } from "@/lib/action";
import { createRole, updateRole } from "@/lib/services/admin";
import { roleSchema, roleUpdateSchema } from "@/lib/validation/admin";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function readPermissionKeys(formData: FormData): string[] {
  return formData.getAll("permissionKeys").map((v) => String(v)).filter(Boolean);
}

export async function createRoleAction(formData: FormData): Promise<void> {
  await runAction(
    "role:manage",
    async (user) => {
      const values = readForm(formData);
      const input = roleSchema.parse({ ...values, permissionKeys: readPermissionKeys(formData) });
      const role = await createRole(input, user);
      revalidatePath("/roles");
      revalidatePath("/staff");
      revalidatePath("/audit");
      redirect(`/roles?created=${encodeURIComponent(role.name)}`);
    },
    formData,
  );
}

export async function updateRoleAction(formData: FormData): Promise<void> {
  await runAction(
    "role:manage",
    async (user) => {
      const values = readForm(formData);
      const id = String(values.id ?? "");
      if (!id) throw new ActionError("Missing role identifier.");
      const input = roleUpdateSchema.parse({ ...values, id, permissionKeys: readPermissionKeys(formData) });
      await updateRole(input, user);
      revalidatePath("/roles");
      revalidatePath("/staff");
      revalidatePath("/audit");
      redirect(`/roles?saved=1`);
    },
    formData,
  );
}
