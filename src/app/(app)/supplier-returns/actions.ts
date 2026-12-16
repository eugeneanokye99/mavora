"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import {
  cancelSupplierReturn,
  completeSupplierReturn,
  createSupplierReturn,
} from "@/lib/services/returns";
import { supplierReturnSchema } from "@/lib/validation/returns";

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

function revalidateSupplierReturns(supplierId?: string) {
  revalidatePath("/supplier-returns");
  revalidatePath("/suppliers");
  if (supplierId) revalidatePath(`/suppliers/${supplierId}`);
  revalidatePath("/inventory");
  revalidatePath("/inventory/batches");
  revalidatePath("/inventory/movements");
  revalidatePath("/products");
  revalidatePath("/");
  revalidatePath("/audit");
}

export async function createSupplierReturnAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "supplier_return:write",
    async (user) => {
      const values = readForm(formData);
      delete values.items;

      const input = supplierReturnSchema.parse({
        ...values,
        items: readJsonArray(formData, "items", "Add at least one batch to the return."),
      });

      const result = await createSupplierReturn(input, user);

      revalidateSupplierReturns(result.supplierId);
      redirect(`/supplier-returns/${result.id}?created=1`);
    },
    formData,
  );
}

export async function completeSupplierReturnAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "supplier_return:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing supplier return identifier.");

      const result = await completeSupplierReturn(id, user);

      revalidateSupplierReturns(result.supplierId);
      redirect(`/supplier-returns/${id}?completed=${encodeURIComponent(result.number)}`);
    },
    formData,
  );
}

export async function cancelSupplierReturnAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "supplier_return:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing supplier return identifier.");

      const result = await cancelSupplierReturn(id, user);

      revalidateSupplierReturns(result.supplierId);
      redirect(`/supplier-returns/${id}?cancelled=${encodeURIComponent(result.number)}`);
    },
    formData,
  );
}
