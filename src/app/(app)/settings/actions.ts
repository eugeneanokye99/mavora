"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { runAction } from "@/lib/action";
import { updateSettings } from "@/lib/services/admin";
import { settingsSchema } from "@/lib/validation/admin";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function updateSettingsAction(formData: FormData): Promise<void> {
  await runAction(
    "settings:manage",
    async (user) => {
      const input = settingsSchema.parse(readForm(formData));
      await updateSettings(input, user);
      revalidatePath("/settings");
      revalidatePath("/", "layout");
      revalidatePath("/audit");
      redirect("/settings?saved=1");
    },
    formData,
  );
}
