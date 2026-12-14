"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import { receiveStock, receiveStockSchema } from "@/lib/services/inventory";
import {
  approveStockAdjustment,
  approveStockCount,
  cancelStockCount,
  createStockAdjustment,
  rejectStockAdjustment,
  saveStockCount,
  startStockCount,
} from "@/lib/services/inventory-controls";
import {
  stockAdjustmentDecisionSchema,
  stockAdjustmentSchema,
  stockCountSaveSchema,
  stockCountStartSchema,
} from "@/lib/validation/inventory-control";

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

function revalidateInventory(productIds: string[] = []) {
  revalidatePath("/inventory");
  revalidatePath("/inventory/batches");
  revalidatePath("/inventory/movements");
  revalidatePath("/inventory/adjustments");
  revalidatePath("/inventory/counts");
  revalidatePath("/products");
  revalidatePath("/");

  for (const productId of productIds) {
    revalidatePath(`/products/${productId}`);
  }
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

// ----------------------------------------------------------------- adjustments

export async function createStockAdjustmentAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:adjust",
    async (user) => {
      const values = readForm(formData);
      delete values.items;

      const input = stockAdjustmentSchema.parse({
        ...values,
        items: readJsonArray(formData, "items", "Add at least one batch to adjust."),
      });

      const adjustment = await createStockAdjustment(input, user);

      revalidateInventory();
      revalidatePath(`/inventory/adjustments/${adjustment.id}`);

      redirect(`/inventory/adjustments/${adjustment.id}?created=1`);
    },
    formData,
  );
}

export async function approveStockAdjustmentAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:adjust:approve",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing adjustment identifier.");

      const result = await approveStockAdjustment(id, user);

      revalidateInventory(result.productIds);
      revalidatePath(`/inventory/adjustments/${id}`);

      redirect(`/inventory/adjustments/${id}?approved=1`);
    },
    formData,
  );
}

export async function rejectStockAdjustmentAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:adjust:approve",
    async (user) => {
      const input = stockAdjustmentDecisionSchema.parse(readForm(formData));
      const result = await rejectStockAdjustment(input.id, input.note, user);

      revalidateInventory();
      revalidatePath(`/inventory/adjustments/${input.id}`);

      redirect(
        `/inventory/adjustments/${input.id}?rejected=${encodeURIComponent(result.reference)}`,
      );
    },
    formData,
  );
}

// ---------------------------------------------------------------- stock counts

export async function startStockCountAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:count",
    async (user) => {
      const input = stockCountStartSchema.parse(readForm(formData));
      const count = await startStockCount(input, user);

      revalidatePath("/inventory/counts");

      redirect(`/inventory/counts/${count.id}?created=1`);
    },
    formData,
  );
}

export async function saveStockCountAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:count",
    async (user) => {
      const values = readForm(formData);
      delete values.items;

      const input = stockCountSaveSchema.parse({
        ...values,
        items: readJsonArray(formData, "items", "The count sheet could not be read. Reload and try again."),
      });

      const result = await saveStockCount(input, user);

      revalidatePath("/inventory/counts");
      revalidatePath(`/inventory/counts/${input.countId}`);

      redirect(
        `/inventory/counts/${input.countId}?${result.submitted ? "submitted" : "saved"}=1`,
      );
    },
    formData,
  );
}

export async function approveStockCountAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:count:approve",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing stock count identifier.");

      const result = await approveStockCount(id, user);

      revalidateInventory(result.productIds);
      revalidatePath(`/inventory/counts/${id}`);

      redirect(`/inventory/counts/${id}?approved=1`);
    },
    formData,
  );
}

export async function cancelStockCountAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "inventory:count",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing stock count identifier.");

      const result = await cancelStockCount(id, user);

      revalidatePath("/inventory/counts");
      revalidatePath(`/inventory/counts/${id}`);

      redirect(`/inventory/counts/${id}?cancelled=${encodeURIComponent(result.reference)}`);
    },
    formData,
  );
}
