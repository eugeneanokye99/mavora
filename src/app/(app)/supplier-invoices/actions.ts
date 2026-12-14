"use server";

import { revalidatePath } from "next/cache";

import { runAction, type ActionState } from "@/lib/action";
import { recordSupplierPayment } from "@/lib/services/procurement";
import { supplierPaymentSchema } from "@/lib/validation/procurement";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function recordSupplierPaymentAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "supplier_payment:write",
    async (user) => {
      const input = supplierPaymentSchema.parse(readForm(formData));
      const result = await recordSupplierPayment(input, user);

      revalidatePath("/supplier-invoices");
      revalidatePath(`/supplier-invoices/${input.invoiceId}`);
      revalidatePath("/suppliers");
      revalidatePath("/");
      revalidatePath("/audit");

      return {
        ok: true,
        message:
          result.status === "PAID"
            ? `Payment ${result.reference} recorded. The invoice is fully paid.`
            : `Payment ${result.reference} recorded. ${result.outstanding} remains outstanding.`,
      };
    },
    formData,
  );
}
