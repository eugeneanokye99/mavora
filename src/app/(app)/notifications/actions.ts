"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { runAction } from "@/lib/action";
import { markAllNotificationsRead, markNotificationRead, refreshNotifications } from "@/lib/services/notifications";

export async function refreshNotificationsAction(formData: FormData): Promise<void> {
  await runAction(
    "notification:read",
    async (user) => {
      await refreshNotifications(user);
      revalidatePath("/notifications");
      revalidatePath("/", "layout");
      redirect("/notifications?refreshed=1");
    },
    formData,
  );
}

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  await runAction(
    "notification:read",
    async () => {
      const id = String(formData.get("id") ?? "");
      if (id) await markNotificationRead(id);
      revalidatePath("/notifications");
      revalidatePath("/", "layout");
      return { ok: true };
    },
    formData,
  );
}

export async function markAllNotificationsReadAction(formData: FormData): Promise<void> {
  await runAction(
    "notification:read",
    async () => {
      await markAllNotificationsRead();
      revalidatePath("/notifications");
      revalidatePath("/", "layout");
      redirect("/notifications");
    },
    formData,
  );
}
