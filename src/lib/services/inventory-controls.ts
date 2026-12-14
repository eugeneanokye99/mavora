import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth-session";
import { nextDocumentNumber } from "@/lib/document-number";
import {
  ADJUSTMENT_REASON_OPTIONS,
  type StockAdjustmentInput,
  type StockCountSaveInput,
  type StockCountStartInput,
} from "@/lib/validation/inventory-control";

/**
 * Inventory controls: stock adjustments (write-offs and corrections) and
 * physical stock counts.
 *
 * Adjustments are two-person by default: anyone with `inventory:adjust` can
 * request one, and only `inventory:adjust:approve` applies it to the shelf.
 * Counts follow the same pattern with `inventory:count` and
 * `inventory:count:approve`.
 */

const REASON_BY_VALUE = new Map(
  ADJUSTMENT_REASON_OPTIONS.map((option) => [option.value, option] as const),
);

const REASON_BY_LABEL = new Map(
  ADJUSTMENT_REASON_OPTIONS.map((option) => [option.label, option] as const),
);

/**
 * Batches that may still be written down or corrected. Depleted and returned
 * batches are already out of the sellable pool, so they are excluded.
 */
const ADJUSTABLE_STATUSES = new Set(["ACTIVE", "QUARANTINED", "EXPIRED", "DAMAGED"]);

function toNumber(value: unknown): number {
  return Number(value ?? 0);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function sameQuantity(left: number, right: number): boolean {
  return Math.abs(left - right) < 0.0005;
}

function isSerializationFailure(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2034"
  );
}

/** Revalues a product from the weighted average of its sellable batches. */
async function revalueProduct(tx: Prisma.TransactionClient, productId: string) {
  const average = await tx.$queryRaw<{ avg: string | null }[]>`
    SELECT (SUM("availableQty" * "unitCost") / NULLIF(SUM("availableQty"), 0))::text AS avg
    FROM "StockBatch"
    WHERE "productId" = ${productId}
      AND status = 'ACTIVE'
      AND "expiryDate" > CURRENT_DATE
      AND "availableQty" > 0
  `;

  const weightedAverage = Number(average[0]?.avg ?? "0");
  if (weightedAverage > 0) {
    await tx.product.update({
      where: { id: productId },
      data: { purchasePrice: weightedAverage },
    });
  }
}

// ----------------------------------------------------------------- adjustments

export type StockAdjustmentResult = { id: string; reference: string };

export async function createStockAdjustment(
  input: StockAdjustmentInput,
  actor: CurrentUser,
): Promise<StockAdjustmentResult> {
  const option = REASON_BY_VALUE.get(input.reason);
  if (!option) throw new ActionError("Choose a reason for the adjustment.");

  const batchIds = input.items.map((item) => item.batchId);
  if (new Set(batchIds).size !== batchIds.length) {
    throw new ActionError("Each batch can only appear once in an adjustment.");
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const batches = await tx.stockBatch.findMany({
          where: { id: { in: batchIds } },
          select: {
            id: true,
            batchNumber: true,
            status: true,
            availableQty: true,
            product: { select: { id: true, name: true, unit: true } },
          },
        });

        if (batches.length !== batchIds.length) {
          throw new ActionError("One of those batches no longer exists.");
        }

        const batchById = new Map(batches.map((batch) => [batch.id, batch]));

        const lines = input.items.map((item) => {
          const batch = batchById.get(item.batchId);
          if (!batch) throw new ActionError("One of those batches no longer exists.");

          if (!ADJUSTABLE_STATUSES.has(batch.status)) {
            throw new ActionError(
              `Batch ${batch.batchNumber} of ${batch.product.name} is ${batch.status
                .toLowerCase()
                .replaceAll("_", " ")} and cannot be adjusted.`,
            );
          }

          const currentQty = round3(toNumber(batch.availableQty));
          const adjustedQty = round3(item.adjustedQty);
          const delta = round3(adjustedQty - currentQty);

          if (sameQuantity(delta, 0)) {
            throw new ActionError(
              `Batch ${batch.batchNumber} already shows ${currentQty} ${batch.product.unit}. Change the counted quantity or remove the row.`,
            );
          }

          if (delta < 0 && input.reason === "FOUND") {
            throw new ActionError("Found stock can only increase a batch, not reduce it.");
          }

          return {
            productId: batch.product.id,
            batchId: batch.id,
            currentQty,
            adjustedQty,
            delta,
          };
        });

        const reference = await nextDocumentNumber(tx, "adjustment", "ADJ");

        const adjustment = await tx.stockAdjustment.create({
          data: {
            reference,
            status: "PENDING",
            reason: option.label,
            notes: input.notes ?? null,
            requestedById: actor.id,
            items: {
              create: lines.map((line) => ({
                productId: line.productId,
                batchId: line.batchId,
                currentQty: line.currentQty.toFixed(3),
                adjustedQty: line.adjustedQty.toFixed(3),
                delta: line.delta.toFixed(3),
              })),
            },
          },
          select: { id: true, reference: true },
        });

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          summary: `Requested stock adjustment ${adjustment.reference} (${option.label}) for ${lines.length} batch${lines.length === 1 ? "" : "es"}.`,
          action: "inventory.adjustment_requested",
          entityType: "StockAdjustment",
          entityId: adjustment.id,
          changes: {
            reference: adjustment.reference,
            reason: option.value,
            lines: lines.map((line) => ({
              batchId: line.batchId,
              delta: line.delta,
            })),
          },
        });

        return adjustment;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError("Stock changed while the adjustment was being recorded. Try again.");
    }
    throw error;
  }
}

export type StockAdjustmentDecisionResult = {
  reference: string;
  productIds: string[];
};

export async function approveStockAdjustment(
  id: string,
  actor: CurrentUser,
): Promise<StockAdjustmentDecisionResult> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const adjustment = await tx.stockAdjustment.findUnique({
          where: { id },
          include: {
            items: {
              include: {
                batch: {
                  select: {
                    id: true,
                    batchNumber: true,
                    status: true,
                    availableQty: true,
                    unitCost: true,
                    locationId: true,
                    product: { select: { id: true, name: true, unit: true } },
                  },
                },
              },
            },
          },
        });

        if (!adjustment) throw new ActionError("That adjustment no longer exists.");
        if (adjustment.status !== "PENDING") {
          throw new ActionError(
            `Adjustment ${adjustment.reference} is ${adjustment.status.toLowerCase()} and can no longer be decided.`,
          );
        }

        const option = REASON_BY_LABEL.get(adjustment.reason);
        const movementType =
          option?.movement === "DAMAGE"
            ? "DAMAGE"
            : option?.movement === "EXPIRY_WRITE_OFF"
              ? "EXPIRY_WRITE_OFF"
              : "ADJUSTMENT";

        const productIds = new Set<string>();
        const touched: { batchNumber: string; delta: number }[] = [];

        for (const [index, item] of adjustment.items.entries()) {
          const batch = item.batch;

          if (!ADJUSTABLE_STATUSES.has(batch.status)) {
            throw new ActionError(
              `Batch ${batch.batchNumber} is ${batch.status.toLowerCase().replaceAll("_", " ")} and can no longer be adjusted. Reject this adjustment and raise a new one.`,
            );
          }

          const liveQty = round3(toNumber(batch.availableQty));
          if (!sameQuantity(liveQty, toNumber(item.currentQty))) {
            throw new ActionError(
              `Stock for batch ${batch.batchNumber} changed since this adjustment was requested. Reject it and raise a new one.`,
            );
          }

          const delta = round3(toNumber(item.delta));
          const nextQty = round3(liveQty + delta);

          if (nextQty < 0) {
            throw new ActionError(
              `Approving this adjustment would make batch ${batch.batchNumber} negative.`,
            );
          }

          const nextStatus =
            nextQty <= 0
              ? movementType === "EXPIRY_WRITE_OFF" || batch.status === "EXPIRED"
                ? ("EXPIRED" as const)
                : movementType === "DAMAGE" || batch.status === "DAMAGED"
                  ? ("DAMAGED" as const)
                  : ("DEPLETED" as const)
              : batch.status === "EXPIRED"
                ? ("EXPIRED" as const)
                : batch.status === "QUARANTINED"
                  ? ("QUARANTINED" as const)
                  : batch.status === "DAMAGED"
                    ? ("DAMAGED" as const)
                    : ("ACTIVE" as const);

          await tx.stockBatch.update({
            where: { id: batch.id },
            data: { availableQty: nextQty.toFixed(3), status: nextStatus },
          });

          await tx.stockMovement.create({
            data: {
              reference: `${adjustment.reference}-M${index + 1}`,
              productId: batch.product.id,
              batchId: batch.id,
              locationId: batch.locationId,
              type: movementType,
              quantityIn: delta > 0 ? delta.toFixed(3) : "0",
              quantityOut: delta < 0 ? Math.abs(delta).toFixed(3) : "0",
              unitCost: batch.unitCost,
              balanceAfter: nextQty.toFixed(3),
              sourceType: "StockAdjustment",
              sourceId: adjustment.id,
              reason: `${adjustment.reason}${adjustment.notes ? `: ${adjustment.notes}` : ""}`,
              userId: actor.id,
            },
          });

          productIds.add(batch.product.id);
          touched.push({ batchNumber: batch.batchNumber, delta });
        }

        await tx.stockAdjustment.update({
          where: { id },
          data: { status: "APPROVED", approvedById: actor.id, decidedAt: new Date() },
        });

        for (const productId of productIds) {
          await revalueProduct(tx, productId);
        }

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "inventory.adjustment_approved",
          entityType: "StockAdjustment",
          entityId: id,
          summary: `Approved stock adjustment ${adjustment.reference} (${adjustment.reason}).`,
          changes: {
            reference: adjustment.reference,
            lines: touched,
          },
        });

        return { reference: adjustment.reference, productIds: [...productIds] };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError("Stock changed while the adjustment was being approved. Try again.");
    }
    throw error;
  }
}

export async function rejectStockAdjustment(
  id: string,
  note: string | undefined,
  actor: CurrentUser,
): Promise<{ reference: string }> {
  return prisma.$transaction(async (tx) => {
    const adjustment = await tx.stockAdjustment.findUnique({
      where: { id },
      select: { reference: true, status: true, notes: true },
    });

    if (!adjustment) throw new ActionError("That adjustment no longer exists.");
    if (adjustment.status !== "PENDING") {
      throw new ActionError(
        `Adjustment ${adjustment.reference} is ${adjustment.status.toLowerCase()} and can no longer be decided.`,
      );
    }

    await tx.stockAdjustment.update({
      where: { id },
      data: {
        status: "REJECTED",
        approvedById: actor.id,
        decidedAt: new Date(),
        notes: [adjustment.notes, note ? `Rejected: ${note}` : null].filter(Boolean).join("\n") || null,
      },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "inventory.adjustment_rejected",
      entityType: "StockAdjustment",
      entityId: id,
      summary: `Rejected stock adjustment ${adjustment.reference}.`,
      changes: { reference: adjustment.reference, note: note ?? null },
    });

    return { reference: adjustment.reference };
  });
}

// ----------------------------------------------------------------- stock counts

export type StockCountResult = { id: string; reference: string };

export async function startStockCount(
  input: StockCountStartInput,
  actor: CurrentUser,
): Promise<StockCountResult> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const location = await tx.stockLocation.findUnique({
          where: { id: input.locationId },
          select: { id: true, name: true, isActive: true },
        });

        if (!location || !location.isActive) {
          throw new ActionError("Choose an active stock location.");
        }

        const open = await tx.stockCount.findFirst({
          where: {
            locationId: location.id,
            status: { in: ["DRAFT", "SUBMITTED"] },
          },
          select: { reference: true },
        });

        if (open) {
          throw new ActionError(
            `Count ${open.reference} is still open for ${location.name}. Finish or cancel it first.`,
          );
        }

        const batches = await tx.stockBatch.findMany({
          where: {
            locationId: location.id,
            status: "ACTIVE",
            availableQty: { gt: 0 },
          },
          orderBy: [{ product: { name: "asc" } }, { expiryDate: "asc" }],
          select: {
            id: true,
            availableQty: true,
            product: { select: { id: true } },
          },
        });

        if (batches.length === 0) {
          throw new ActionError(`There is no active stock to count in ${location.name}.`);
        }

        const reference = await nextDocumentNumber(tx, "stock_count", "CNT");

        const count = await tx.stockCount.create({
          data: {
            reference,
            status: "DRAFT",
            locationId: location.id,
            notes: input.notes ?? null,
            startedById: actor.id,
            items: {
              create: batches.map((batch) => ({
                productId: batch.product.id,
                batchId: batch.id,
                expectedQty: batch.availableQty,
              })),
            },
          },
          select: { id: true, reference: true },
        });

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "inventory.count_started",
          entityType: "StockCount",
          entityId: count.id,
          summary: `Started stock count ${count.reference} at ${location.name} across ${batches.length} batch${batches.length === 1 ? "" : "es"}.`,
          changes: {
            reference: count.reference,
            location: location.name,
            batches: batches.length,
          },
        });

        return count;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError("A count was started at the same time. Reload and try again.");
    }
    throw error;
  }
}

export type StockCountSaveResult = { reference: string; submitted: boolean };

export async function saveStockCount(
  input: StockCountSaveInput,
  actor: CurrentUser,
): Promise<StockCountSaveResult> {
  return prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.findUnique({
      where: { id: input.countId },
      select: { id: true, reference: true, status: true },
    });

    if (!count) throw new ActionError("That stock count no longer exists.");
    if (count.status !== "DRAFT") {
      throw new ActionError(`Count ${count.reference} is ${count.status.toLowerCase()} and can no longer be edited.`);
    }

    const items = await tx.stockCountItem.findMany({
      where: { countId: count.id },
      select: { id: true, expectedQty: true },
    });

    const itemById = new Map(items.map((item) => [item.id, item]));

    for (const line of input.items) {
      const item = itemById.get(line.itemId);
      if (!item) {
        throw new ActionError("That count line is not part of this count.");
      }

      const countedQty = line.countedQty === null ? null : round3(line.countedQty);
      const variance =
        countedQty === null ? null : round3(countedQty - toNumber(item.expectedQty));

      await tx.stockCountItem.update({
        where: { id: item.id },
        data: {
          countedQty: countedQty === null ? null : countedQty.toFixed(3),
          variance: variance === null ? null : variance.toFixed(3),
        },
      });
    }

    if (input.intent === "submit") {
      const uncounted = await tx.stockCountItem.count({
        where: { countId: count.id, countedQty: null },
      });

      if (uncounted > 0) {
        throw new ActionError(
          `${uncounted} batch${uncounted === 1 ? " has" : "es have"} no counted quantity yet. Enter every line before submitting.`,
        );
      }

      await tx.stockCount.update({
        where: { id: count.id },
        data: { status: "SUBMITTED", submittedAt: new Date() },
      });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "inventory.count_submitted",
        entityType: "StockCount",
        entityId: count.id,
        summary: `Submitted stock count ${count.reference} for approval.`,
        changes: { reference: count.reference },
      });
    }

    return { reference: count.reference, submitted: input.intent === "submit" };
  });
}

export type StockCountApprovalResult = {
  reference: string;
  productIds: string[];
  varianceLines: number;
  netVariance: number;
};

export async function approveStockCount(
  id: string,
  actor: CurrentUser,
): Promise<StockCountApprovalResult> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const count = await tx.stockCount.findUnique({
          where: { id },
          include: {
            items: {
              include: {
                batch: {
                  select: {
                    id: true,
                    batchNumber: true,
                    status: true,
                    availableQty: true,
                    unitCost: true,
                    locationId: true,
                    product: { select: { id: true } },
                  },
                },
              },
            },
          },
        });

        if (!count) throw new ActionError("That stock count no longer exists.");
        if (count.status !== "SUBMITTED") {
          throw new ActionError(
            `Count ${count.reference} is ${count.status.toLowerCase()} and is not awaiting approval.`,
          );
        }

        const productIds = new Set<string>();
        let varianceLines = 0;
        let netVariance = 0;

        for (const [index, item] of count.items.entries()) {
          const countedQty = item.countedQty === null ? null : round3(toNumber(item.countedQty));
          if (countedQty === null) {
            throw new ActionError(
              `Batch ${item.batch.batchNumber} has no counted quantity. Submit the count again once every line is filled.`,
            );
          }

          // Check every line, including those that matched, so an approval can
          // never silently bless stock that moved while the sheet was open.
          const liveQty = round3(toNumber(item.batch.availableQty));
          if (
            item.batch.status !== "ACTIVE" ||
            !sameQuantity(liveQty, toNumber(item.expectedQty))
          ) {
            throw new ActionError(
              `Stock for batch ${item.batch.batchNumber} changed after the count started. Cancel this count and start a new one.`,
            );
          }

          const variance = round3(countedQty - toNumber(item.expectedQty));
          if (sameQuantity(variance, 0)) continue;

          await tx.stockBatch.update({
            where: { id: item.batch.id },
            data: {
              availableQty: countedQty.toFixed(3),
              status: countedQty <= 0 ? "DEPLETED" : "ACTIVE",
            },
          });

          await tx.stockMovement.create({
            data: {
              reference: `${count.reference}-M${index + 1}`,
              productId: item.batch.product.id,
              batchId: item.batch.id,
              locationId: item.batch.locationId,
              type: "COUNT_VARIANCE",
              quantityIn: variance > 0 ? variance.toFixed(3) : "0",
              quantityOut: variance < 0 ? Math.abs(variance).toFixed(3) : "0",
              unitCost: item.batch.unitCost,
              balanceAfter: countedQty.toFixed(3),
              sourceType: "StockCount",
              sourceId: count.id,
              reason: `Stock count ${count.reference}`,
              userId: actor.id,
            },
          });

          productIds.add(item.batch.product.id);
          varianceLines += 1;
          netVariance = round3(netVariance + variance);
        }

        await tx.stockCount.update({
          where: { id },
          data: { status: "APPROVED", approvedById: actor.id, approvedAt: new Date() },
        });

        for (const productId of productIds) {
          await revalueProduct(tx, productId);
        }

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "inventory.count_approved",
          entityType: "StockCount",
          entityId: id,
          summary: `Approved stock count ${count.reference}: ${varianceLines} variance line${varianceLines === 1 ? "" : "s"}, net ${netVariance >= 0 ? "+" : ""}${netVariance}.`,
          changes: {
            reference: count.reference,
            varianceLines,
            netVariance,
          },
        });

        return {
          reference: count.reference,
          productIds: [...productIds],
          varianceLines,
          netVariance,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError("Stock changed while the count was being approved. Try again.");
    }
    throw error;
  }
}

export async function cancelStockCount(
  id: string,
  actor: CurrentUser,
): Promise<{ reference: string }> {
  return prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.findUnique({
      where: { id },
      select: { reference: true, status: true },
    });

    if (!count) throw new ActionError("That stock count no longer exists.");
    if (!["DRAFT", "SUBMITTED"].includes(count.status)) {
      throw new ActionError(
        `Count ${count.reference} is ${count.status.toLowerCase()} and can no longer be cancelled.`,
      );
    }

    await tx.stockCount.update({
      where: { id },
      data: { status: "CANCELLED" },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "inventory.count_cancelled",
      entityType: "StockCount",
      entityId: id,
      summary: `Cancelled stock count ${count.reference}.`,
      changes: { reference: count.reference, previousStatus: count.status },
    });

    return { reference: count.reference };
  });
}
