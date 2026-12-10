import "server-only";

import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import { nextDocumentNumber } from "@/lib/document-number";
import type { CurrentUser } from "@/lib/auth-session";

export const receiveStockSchema = z.object({
  productId: z.string().min(1, "Choose a product."),
  locationId: z.string().min(1, "Choose a location."),
  batchNumber: z.string().trim().min(1, "Enter the supplier batch number.").max(60),
  expiryDate: z.string().min(1, "Enter the expiry date."),
  manufacturingDate: z.string().optional(),
  quantity: z.coerce.number().positive("Quantity must be greater than zero."),
  unitCost: z.coerce.number().min(0, "Cost cannot be negative."),
  sellingPrice: z.coerce.number().min(0, "Price cannot be negative."),
  notes: z.string().trim().max(240).optional(),
});

export type ReceiveStockInput = z.infer<typeof receiveStockSchema>;

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function todayUtc(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

export type ReceiveStockResult = {
  batchId: string;
  reference: string;
  batchNumber: string;
  availableQty: string;
};

/**
 * Receives a batch of stock into a location, writes the immutable movement,
 * revalues the product using the weighted average of sellable stock, and
 * records the audit trail. All in one transaction.
 */
export async function receiveStock(
  input: ReceiveStockInput,
  actor: CurrentUser,
): Promise<ReceiveStockResult> {
  const expiryDate = dateOnly(input.expiryDate);
  const manufacturingDate = input.manufacturingDate
    ? dateOnly(input.manufacturingDate)
    : undefined;

  if (Number.isNaN(expiryDate.getTime())) {
    throw new ActionError("The expiry date is not valid.");
  }

  if (expiryDate <= todayUtc()) {
    throw new ActionError("Expired stock cannot be received. Check the batch expiry date.");
  }

  if (manufacturingDate && manufacturingDate >= expiryDate) {
    throw new ActionError("The manufacturing date must be before the expiry date.");
  }

  return prisma.$transaction(async (tx) => {
    const [product, location] = await Promise.all([
      tx.product.findUnique({ where: { id: input.productId }, select: { id: true, name: true, sku: true, unit: true, status: true } }),
      tx.stockLocation.findUnique({ where: { id: input.locationId }, select: { id: true, name: true, isActive: true } }),
    ]);

    if (!product) throw new ActionError("That product no longer exists.");
    if (product.status === "DISCONTINUED") {
      throw new ActionError(`${product.name} is discontinued and cannot receive new stock.`);
    }
    if (!location || !location.isActive) {
      throw new ActionError("Choose an active stock location.");
    }

    const existing = await tx.stockBatch.findFirst({
      where: {
        productId: product.id,
        batchNumber: input.batchNumber,
        expiryDate,
        locationId: location.id,
      },
      select: { id: true, availableQty: true, unitCost: true, status: true },
    });

    let batchId: string;
    let availableQty: string;

    if (existing) {
      if (existing.status !== "ACTIVE") {
        throw new ActionError(
          `Batch ${input.batchNumber} is ${existing.status.toLowerCase()} and cannot receive more stock.`,
        );
      }

      const oldQty = Number(existing.availableQty);
      const oldCost = Number(existing.unitCost);
      const weightedCost =
        oldQty + input.quantity > 0
          ? (oldQty * oldCost + input.quantity * input.unitCost) / (oldQty + input.quantity)
          : input.unitCost;

      const updated = await tx.stockBatch.update({
        where: { id: existing.id },
        data: {
          receivedQty: { increment: input.quantity },
          availableQty: { increment: input.quantity },
          unitCost: weightedCost,
          sellingPrice: input.sellingPrice,
        },
        select: { id: true, availableQty: true },
      });

      batchId = updated.id;
      availableQty = updated.availableQty.toString();
    } else {
      const created = await tx.stockBatch.create({
        data: {
          productId: product.id,
          locationId: location.id,
          batchNumber: input.batchNumber,
          manufacturingDate,
          expiryDate,
          receivedQty: input.quantity,
          availableQty: input.quantity,
          unitCost: input.unitCost,
          sellingPrice: input.sellingPrice,
          status: "ACTIVE",
          notes: input.notes,
        },
        select: { id: true, availableQty: true },
      });

      batchId = created.id;
      availableQty = created.availableQty.toString();
    }

    const reference = await nextDocumentNumber(tx, "stock_in", "STK");

    await tx.stockMovement.create({
      data: {
        reference,
        productId: product.id,
        batchId,
        locationId: location.id,
        type: "RECEIPT",
        quantityIn: input.quantity,
        balanceAfter: availableQty,
        unitCost: input.unitCost,
        sourceType: "ManualReceipt",
        sourceId: batchId,
        reason: input.notes ?? `Received into ${location.name}`,
        userId: actor.id,
      },
    });

    const average = await tx.$queryRaw<{ avg: string | null }[]>`
      SELECT (SUM("availableQty" * "unitCost") / NULLIF(SUM("availableQty"), 0))::text AS avg
      FROM "StockBatch"
      WHERE "productId" = ${product.id}
        AND status = 'ACTIVE'
        AND "expiryDate" > CURRENT_DATE
    `;

    const weightedAverage = Number(average[0]?.avg ?? "0");
    if (weightedAverage > 0) {
      await tx.product.update({
        where: { id: product.id },
        data: { purchasePrice: weightedAverage },
      });
    }

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "inventory.received",
      entityType: "StockBatch",
      entityId: batchId,
      summary: `Received ${input.quantity} ${product.unit} of ${product.name} (batch ${input.batchNumber}) into ${location.name}.`,
      changes: {
        reference,
        quantity: input.quantity,
        unitCost: input.unitCost,
        sellingPrice: input.sellingPrice,
        expiryDate: input.expiryDate,
      },
    });

    return {
      batchId,
      reference,
      batchNumber: input.batchNumber,
      availableQty,
    };
  });
}
