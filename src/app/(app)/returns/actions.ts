"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import { createSalesReturn } from "@/lib/services/returns";
import { salesReturnSchema } from "@/lib/validation/returns";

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

export async function createSalesReturnAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "sale:refund",
    async (user) => {
      const values = readForm(formData);
      delete values.items;

      const input = salesReturnSchema.parse({
        ...values,
        items: readJsonArray(formData, "items", "Choose at least one item to return."),
      });

      const result = await createSalesReturn(input, user);

      revalidatePath("/returns");
      revalidatePath("/sales");
      revalidatePath(`/sales/${input.saleId}`);
      revalidatePath("/inventory");
      revalidatePath("/inventory/batches");
      revalidatePath("/inventory/movements");
      revalidatePath("/customers");
      revalidatePath("/pos");
      revalidatePath("/");
      revalidatePath("/audit");

      if (result.customerId) revalidatePath(`/customers/${result.customerId}`);

      redirect(`/returns/${result.id}?created=1`);
    },
    formData,
  );
}
