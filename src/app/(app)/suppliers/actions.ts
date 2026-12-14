"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import {
  createSupplier,
  setSupplierStatus,
  updateSupplier,
} from "@/lib/services/procurement";
import { supplierSchema } from "@/lib/validation/procurement";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function createSupplierAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "supplier:write",
    async (user) => {
      const input = supplierSchema.parse(readForm(formData));
      const supplier = await createSupplier(input, user);

      revalidatePath("/suppliers");
      revalidatePath("/");
      redirect(`/suppliers/${supplier.id}?created=1`);
    },
    formData,
  );
}

export async function updateSupplierAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "supplier:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing supplier identifier.");

      const input = supplierSchema.parse(readForm(formData));
      const supplier = await updateSupplier(id, input, user);

      revalidatePath("/suppliers");
      revalidatePath(`/suppliers/${id}`);
      redirect(`/suppliers/${supplier.id}?updated=1`);
    },
    formData,
  );
}

export async function setSupplierStatusAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "supplier:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      const status = String(formData.get("status") ?? "");

      if (!id || !["ACTIVE", "INACTIVE", "BLACKLISTED"].includes(status)) {
        throw new ActionError("Invalid supplier status change.");
      }

      const result = await setSupplierStatus(
        id,
        status as "ACTIVE" | "INACTIVE" | "BLACKLISTED",
        user,
      );

      revalidatePath("/suppliers");
      revalidatePath(`/suppliers/${id}`);

      return {
        ok: true,
        message: `${result.name} is now ${result.status.toLowerCase()}.`,
      };
    },
    formData,
  );
}
