"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import { closeCashSession, openCashSession } from "@/lib/services/finance";
import { cashCloseSchema, cashOpenSchema } from "@/lib/validation/finance";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function openCashSessionAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "cash:manage",
    async (user) => {
      const input = cashOpenSchema.parse(readForm(formData));
      const session = await openCashSession(input, user);

      revalidatePath("/cash");
      revalidatePath("/");
      revalidatePath("/audit");
      redirect(`/cash/${session.id}?opened=1`);
    },
    formData,
  );
}

export async function closeCashSessionAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "cash:manage",
    async (user) => {
      const input = cashCloseSchema.parse(readForm(formData));

      if (!input.sessionId) throw new ActionError("Missing cash session identifier.");

      const result = await closeCashSession(input, user);

      revalidatePath("/cash");
      revalidatePath(`/cash/${input.sessionId}`);
      revalidatePath("/");
      revalidatePath("/audit");
      redirect(`/cash/${input.sessionId}?closed=1`);
    },
    formData,
  );
}
