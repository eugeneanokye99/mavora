"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { runAction, type ActionState } from "@/lib/action";
import { recordExpense } from "@/lib/services/finance";
import { expenseSchema } from "@/lib/validation/finance";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function recordExpenseAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "expense:write",
    async (user) => {
      const input = expenseSchema.parse(readForm(formData));
      const expense = await recordExpense(input, user);

      revalidatePath("/expenses");
      revalidatePath("/cash");
      revalidatePath("/");
      revalidatePath("/audit");

      redirect(`/expenses?recorded=${encodeURIComponent(expense.reference)}`);
    },
    formData,
  );
}
