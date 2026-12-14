"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ActionError, runAction, type ActionState } from "@/lib/action";
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  createPurchaseOrder,
  receiveGoods,
  submitPurchaseOrder,
  updatePurchaseOrder,
} from "@/lib/services/procurement";
import {
  goodsReceiptSchema,
  purchaseOrderSchema,
} from "@/lib/validation/procurement";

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

function readOrderForm(formData: FormData) {
  const values = readForm(formData);
  delete values.items;

  return purchaseOrderSchema.parse({
    ...values,
    items: readJsonArray(formData, "items", "Add at least one order line."),
  });
}

function readReceiptForm(formData: FormData) {
  const values = readForm(formData);
  delete values.lines;

  return goodsReceiptSchema.parse({
    ...values,
    lines: readJsonArray(formData, "lines", "Enter the received quantities."),
  });
}

export async function createPurchaseOrderAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "purchase_order:write",
    async (user) => {
      const input = readOrderForm(formData);
      const order = await createPurchaseOrder(input, user);

      revalidatePath("/purchase-orders");
      revalidatePath("/");
      redirect(`/purchase-orders/${order.id}?created=1`);
    },
    formData,
  );
}

export async function updatePurchaseOrderAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "purchase_order:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing purchase order identifier.");

      const input = readOrderForm(formData);
      const order = await updatePurchaseOrder(id, input, user);

      revalidatePath("/purchase-orders");
      revalidatePath(`/purchase-orders/${id}`);
      redirect(`/purchase-orders/${order.id}?updated=1`);
    },
    formData,
  );
}

export async function submitPurchaseOrderAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "purchase_order:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing purchase order identifier.");

      const number = await submitPurchaseOrder(id, user);

      revalidatePath("/purchase-orders");
      revalidatePath(`/purchase-orders/${id}`);
      revalidatePath("/");

      return { ok: true, message: `${number} was submitted for approval.` };
    },
    formData,
  );
}

export async function approvePurchaseOrderAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "purchase_order:approve",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing purchase order identifier.");

      const number = await approvePurchaseOrder(id, user);

      revalidatePath("/purchase-orders");
      revalidatePath(`/purchase-orders/${id}`);
      revalidatePath("/");

      return { ok: true, message: `${number} was approved and can now receive goods.` };
    },
    formData,
  );
}

export async function cancelPurchaseOrderAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "purchase_order:write",
    async (user) => {
      const id = String(formData.get("id") ?? "");
      if (!id) throw new ActionError("Missing purchase order identifier.");

      const number = await cancelPurchaseOrder(id, user);

      revalidatePath("/purchase-orders");
      revalidatePath(`/purchase-orders/${id}`);
      revalidatePath("/");

      return { ok: true, message: `${number} was cancelled.` };
    },
    formData,
  );
}

export async function receiveGoodsAction(formData: FormData): Promise<ActionState> {
  return runAction(
    "goods_receipt:write",
    async (user) => {
      const input = readReceiptForm(formData);
      const receipt = await receiveGoods(input, user);

      revalidatePath("/goods-receipts");
      revalidatePath(`/goods-receipts/${receipt.receiptId}`);
      revalidatePath("/purchase-orders");
      revalidatePath(`/purchase-orders/${input.purchaseOrderId}`);
      revalidatePath("/inventory");
      revalidatePath("/inventory/batches");
      revalidatePath("/inventory/movements");
      revalidatePath("/supplier-invoices");
      revalidatePath("/");
      redirect(`/goods-receipts/${receipt.receiptId}?created=1`);
    },
    formData,
  );
}
