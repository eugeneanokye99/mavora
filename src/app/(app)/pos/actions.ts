"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import { checkoutSale, saleCheckoutSchema } from "@/lib/services/sales";

export async function createSaleAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "sale:create",
    async (user) => {
      const raw = String(formData.get("payload") ?? "");
      let payload: unknown;

      try {
        payload = JSON.parse(raw);
      } catch {
        throw new ActionError("The sale could not be read. Please clear the cart and try again.");
      }

      const input = saleCheckoutSchema.parse(payload);
      const result = await checkoutSale(input, user);

      revalidatePath("/pos");
      revalidatePath("/sales");
      revalidatePath("/inventory");
      revalidatePath("/inventory/batches");
      revalidatePath("/inventory/movements");
      revalidatePath("/products");
      revalidatePath("/prescriptions");
      revalidatePath("/patients");
      revalidatePath("/");
      if (result.prescriptionId) {
        revalidatePath(`/prescriptions/${result.prescriptionId}`);
      }
      if (result.patientId) {
        revalidatePath(`/patients/${result.patientId}`);
      }

      redirect(`/sales/${result.saleId}?created=1`);
    },
    formData,
  );
}
