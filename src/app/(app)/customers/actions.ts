"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import {
  createCustomer,
  recordCustomerPayment,
  setCustomerStatus,
  updateCustomer,
} from "@/lib/services/customers";
import { customerPaymentSchema, customerSchema } from "@/lib/validation/customer";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function createCustomerAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "customer:write",
    async (user) => {
      const input = customerSchema.parse(readForm(formData));
      const customer = await createCustomer(input, user);

      revalidatePath("/customers");
      revalidatePath("/pos");
      revalidatePath("/");
      redirect(`/customers/${customer.id}?created=1`);
    },
    formData,
  );
}

export async function updateCustomerAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "customer:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing customer identifier.");

      const input = customerSchema.parse(readForm(formData));
      const customer = await updateCustomer(id, input, user);

      revalidatePath("/customers");
      revalidatePath(`/customers/${id}`);
      revalidatePath("/pos");
      redirect(`/customers/${customer.id}?updated=1`);
    },
    formData,
  );
}

export async function setCustomerStatusAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "customer:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      const status = String(formData.get("status") ?? "");

      if (!id || !["active", "inactive"].includes(status)) {
        throw new ActionError("Invalid customer status change.");
      }

      const result = await setCustomerStatus(id, status === "active", user);

      revalidatePath("/customers");
      revalidatePath(`/customers/${id}`);
      revalidatePath("/pos");

      return {
        ok: true,
        message: `${result.name} is now ${result.isActive ? "active" : "inactive"}.`,
      };
    },
    formData,
  );
}

export async function recordCustomerPaymentAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "customer:write",
    async (user) => {
      const input = customerPaymentSchema.parse(readForm(formData));
      const result = await recordCustomerPayment(input, user);

      revalidatePath("/customers");
      revalidatePath(`/customers/${input.customerId}`);
      revalidatePath("/pos");
      revalidatePath("/sales");
      revalidatePath("/");
      for (const saleId of result.saleIds) {
        revalidatePath(`/sales/${saleId}`);
      }
      redirect(`/customers/${input.customerId}?payment=${encodeURIComponent(result.reference)}`);
    },
    formData,
  );
}
