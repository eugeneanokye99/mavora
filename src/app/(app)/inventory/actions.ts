"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { runAction, type ActionState } from "@/lib/action";
import { receiveStock, receiveStockSchema } from "@/lib/services/inventory";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function receiveStockAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:receive",
    async (user) => {
      const input = receiveStockSchema.parse(readForm(formData));
      const result = await receiveStock(input, user);

      revalidatePath("/inventory");
      revalidatePath("/inventory/batches");
      revalidatePath("/inventory/movements");
      revalidatePath(`/products/${input.productId}`);
      revalidatePath("/");

      redirect(`/products/${input.productId}?received=${encodeURIComponent(result.reference)}`);
    },
    formData,
  );
}
