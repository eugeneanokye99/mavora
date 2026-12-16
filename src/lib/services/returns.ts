import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma, type PaymentMethod } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth-session";
import { nextDocumentNumber } from "@/lib/document-number";
import {
  SALES_RETURN_REASON_LABELS,
  RETURN_DISPOSITION_LABELS,
  type SalesReturnInput,
  type SupplierReturnInput,
} from "@/lib/validation/returns";

/**
 * Customer returns/refunds and supplier returns.
 *
 * A customer return always restates the sale (REFUNDED/PARTIALLY_REFUNDED) and
 * either reduces what the customer still owes or pays money back. Supplier
 * returns are drafted first and only move stock when completed, so a buyer can
 * capture the paperwork before the goods leave the shelf.
 */

const PESEWAS = 100;

function toPesewas(value: unknown): number {
  return Math.round(Number(value) * PESEWAS);
}

function money(pesewas: number): string {
  return (pesewas / PESEWAS).toFixed(2);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function todayUtc(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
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

type PreparedLine = {
  saleItemId: string;
  batchId: string;
  quantity: number;
  unitPrice: string;
  disposition: "RESTOCK" | "QUARANTINE" | "DISPOSE";
  condition: string | null;
  productId: string;
  batchNumber: string;
  expiryDate: Date;
  locationId: string;
  availableQty: number;
  unitCost: string;
};

export type SalesReturnResult = {
  id: string;
  number: string;
  customerId: string | null;
  refundAmount: string;
  creditedToAccount: string;
  cashRefunded: string;
  restocked: number;
  quarantined: number;
  disposed: number;
};

export async function createSalesReturn(
  input: SalesReturnInput,
  actor: CurrentUser,
): Promise<SalesReturnResult> {
  const reason = SALES_RETURN_REASON_LABELS[input.reason];

  const seen = new Set<string>();
  for (const item of input.items) {
    if (seen.has(item.saleItemId)) {
      throw new ActionError("Each sale line can only appear once on a return.");
    }
    seen.add(item.saleItemId);
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const sale = await tx.sale.findUnique({
          where: { id: input.saleId },
          select: {
            id: true,
            number: true,
            status: true,
            customerId: true,
            total: true,
            balanceDue: true,
            customer: { select: { id: true, name: true, balance: true } },
            returns: { select: { id: true, refundAmount: true } },
            items: {
              select: {
                id: true,
                productId: true,
                description: true,
                quantity: true,
                unitPrice: true,
                lineTotal: true,
                batches: {
                  orderBy: { batch: { expiryDate: "asc" } },
                  select: {
                    batchId: true,
                    quantity: true,
                    unitPrice: true,
                    batch: {
                      select: {
                        id: true,
                        batchNumber: true,
                        expiryDate: true,
                        locationId: true,
                        status: true,
                        availableQty: true,
                        unitCost: true,
                      },
                    },
                  },
                },
                returnItems: { select: { quantity: true, batchId: true } },
              },
            },
          },
        });

        if (!sale) throw new ActionError("That sale no longer exists.");
        if (sale.status === "VOIDED") {
          throw new ActionError(`${sale.number} was voided and cannot be returned.`);
        }

        const itemById = new Map(sale.items.map((item) => [item.id, item]));
        const today = todayUtc();

        let refundPesewas = 0;
        const prepared: PreparedLine[] = [];
        const returnedByItem = new Map<string, number>();

        for (const entry of input.items) {
          const saleItem = itemById.get(entry.saleItemId);
          if (!saleItem) {
            throw new ActionError("One of the selected lines is not on this sale.");
          }

          const sold = round3(Number(saleItem.quantity));
          const alreadyReturned = round3(
            saleItem.returnItems.reduce((sum, item) => sum + Number(item.quantity), 0),
          );
          const remaining = round3(sold - alreadyReturned);
          const quantity = round3(entry.quantity);

          if (remaining <= 0.0005) {
            throw new ActionError(
              `${saleItem.description} has already been returned in full.`,
            );
          }
          if (quantity > remaining + 0.0005) {
            throw new ActionError(
              `Only ${remaining} of ${saleItem.description} can still be returned.`,
            );
          }

          const lineTotalPesewas = toPesewas(saleItem.lineTotal);
          refundPesewas += Math.round((lineTotalPesewas / sold) * quantity);

          const returnedByBatch = new Map<string, number>();
          for (const returned of saleItem.returnItems) {
            returnedByBatch.set(
              returned.batchId,
              round3((returnedByBatch.get(returned.batchId) ?? 0) + Number(returned.quantity)),
            );
          }

          let unallocated = quantity;

          for (const allocation of saleItem.batches) {
            if (unallocated <= 0.0005) break;

            const capacity = round3(
              Number(allocation.quantity) - (returnedByBatch.get(allocation.batchId) ?? 0),
            );
            if (capacity <= 0.0005) continue;

            const take = round3(Math.min(unallocated, capacity));
            unallocated = round3(unallocated - take);

            const expired = new Date(allocation.batch.expiryDate) < today;
            let disposition = entry.disposition;

            // Never put expired, quarantined or damaged stock back into the
            // FEFO pool, even when the counter asks to restock it.
            if (
              disposition === "RESTOCK" &&
              (expired ||
                ["EXPIRED", "QUARANTINED", "DAMAGED"].includes(allocation.batch.status))
            ) {
              disposition = "QUARANTINE";
            }

            prepared.push({
              saleItemId: saleItem.id,
              batchId: allocation.batchId,
              quantity: take,
              unitPrice: money(toPesewas(allocation.unitPrice)),
              disposition,
              condition: entry.condition ?? null,
              productId: saleItem.productId,
              batchNumber: allocation.batch.batchNumber,
              expiryDate: allocation.batch.expiryDate,
              locationId: allocation.batch.locationId,
              availableQty: Number(allocation.batch.availableQty),
              unitCost: money(toPesewas(allocation.batch.unitCost)),
            });
          }

          if (unallocated > 0.0005) {
            throw new ActionError(
              `The returned quantity for ${saleItem.description} could not be traced back to its sale batches. Return the remaining lines individually.`,
            );
          }

          returnedByItem.set(
            saleItem.id,
            round3(alreadyReturned + quantity),
          );
        }

        const alreadyRefundedPesewas = sale.returns.reduce(
          (sum, entry) => sum + toPesewas(entry.refundAmount),
          0,
        );
        const remainingRefundable = Math.max(
          0,
          toPesewas(sale.total) - alreadyRefundedPesewas,
        );
        if (refundPesewas > remainingRefundable) {
          refundPesewas = remainingRefundable;
        }
        if (refundPesewas <= 0) {
          throw new ActionError("This return has no refundable value left.");
        }

        const balancePesewas = toPesewas(sale.balanceDue);
        const creditPesewas = Math.min(refundPesewas, balancePesewas);
        const cashPesewas = refundPesewas - creditPesewas;

        if (cashPesewas > 0 && !input.refundMethod) {
          throw new ActionError(
            `This return pays back ${money(cashPesewas)}. Choose how the customer is refunded.`,
          );
        }

        const number = await nextDocumentNumber(tx, "sales_return", "SRT");

        const salesReturn = await tx.salesReturn.create({
          data: {
            number,
            saleId: sale.id,
            status: "COMPLETED",
            reason,
            refundMethod: cashPesewas > 0 ? (input.refundMethod as PaymentMethod) : null,
            refundAmount: money(refundPesewas),
            processedById: actor.id,
            notes: input.notes ?? null,
          },
          select: { id: true, number: true },
        });

        let movementIndex = 0;
        const productIdsToRevalue = new Set<string>();
        let restocked = 0;
        let quarantined = 0;
        let disposed = 0;

        for (const line of prepared) {
          await tx.salesReturnItem.create({
            data: {
              returnId: salesReturn.id,
              saleItemId: line.saleItemId,
              batchId: line.batchId,
              quantity: line.quantity.toFixed(3),
              unitPrice: line.unitPrice,
              disposition: line.disposition,
              condition: line.condition,
            },
          });

          if (line.disposition === "DISPOSE") {
            disposed += 1;
            continue;
          }

          const expired = line.expiryDate < today;
          const nextQty = round3(line.availableQty + line.quantity);
          const nextStatus =
            line.disposition === "QUARANTINE"
              ? expired
                ? ("EXPIRED" as const)
                : ("QUARANTINED" as const)
              : expired
                ? ("EXPIRED" as const)
                : ("ACTIVE" as const);

          await tx.stockBatch.update({
            where: { id: line.batchId },
            data: { availableQty: nextQty.toFixed(3), status: nextStatus },
          });

          movementIndex += 1;
          await tx.stockMovement.create({
            data: {
              reference: `${salesReturn.number}-M${movementIndex}`,
              productId: line.productId,
              batchId: line.batchId,
              locationId: line.locationId,
              type: "RETURN_IN",
              quantityIn: line.quantity.toFixed(3),
              unitCost: line.unitCost,
              balanceAfter: nextQty.toFixed(3),
              sourceType: "SalesReturn",
              sourceId: salesReturn.id,
              reason: `${salesReturn.number} · ${reason} · ${RETURN_DISPOSITION_LABELS[line.disposition]}`,
              userId: actor.id,
            },
          });

          if (line.disposition === "RESTOCK") {
            restocked += 1;
            productIdsToRevalue.add(line.productId);
          } else {
            quarantined += 1;
          }
        }

        for (const productId of productIdsToRevalue) {
          await revalueProduct(tx, productId);
        }

        const fullyReturned = sale.items.every((item) => {
          const returned =
            returnedByItem.get(item.id) ??
            round3(item.returnItems.reduce((sum, entry) => sum + Number(entry.quantity), 0));
          return returned >= round3(Number(item.quantity)) - 0.0005;
        });

        await tx.sale.update({
          where: { id: sale.id },
          data: {
            status: fullyReturned ? "REFUNDED" : "PARTIALLY_REFUNDED",
            balanceDue: money(balancePesewas - creditPesewas),
          },
        });

        if (creditPesewas > 0 && sale.customer) {
          const currentBalance = toPesewas(sale.customer.balance);
          await tx.customer.update({
            where: { id: sale.customer.id },
            data: { balance: money(Math.max(0, currentBalance - creditPesewas)) },
          });
        }

        if (cashPesewas > 0 && input.refundMethod) {
          const paymentReference = await nextDocumentNumber(tx, "payment", "PAY");

          await tx.payment.create({
            data: {
              reference: paymentReference,
              saleId: sale.id,
              customerId: sale.customerId,
              direction: "OUT",
              method: input.refundMethod as PaymentMethod,
              amount: money(cashPesewas),
              status: "CONFIRMED",
              notes: `Refund for ${sale.number} (${salesReturn.number})`,
              recordedById: actor.id,
            },
          });
        }

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "sales_return.created",
          entityType: "SalesReturn",
          entityId: salesReturn.id,
          summary: `Returned goods against ${sale.number} for ${money(refundPesewas)} (${reason}).`,
          changes: {
            reference: salesReturn.number,
            refund: money(refundPesewas),
            creditedToAccount: money(creditPesewas),
            cashRefunded: money(cashPesewas),
            lines: prepared.map((line) => ({
              batch: line.batchNumber,
              quantity: line.quantity,
              disposition: line.disposition,
            })),
          },
        });

        return {
          id: salesReturn.id,
          number: salesReturn.number,
          customerId: sale.customerId,
          refundAmount: money(refundPesewas),
          creditedToAccount: money(creditPesewas),
          cashRefunded: money(cashPesewas),
          restocked,
          quarantined,
          disposed,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 25_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError(
        "Stock changed while the return was being processed. Check the lines and try again.",
      );
    }
    throw error;
  }
}

export type SupplierReturnResult = { id: string; number: string; total: string; supplierId: string };

export async function createSupplierReturn(
  input: SupplierReturnInput,
  actor: CurrentUser,
): Promise<SupplierReturnResult> {
  const batchIds = input.items.map((item) => item.batchId);
  if (new Set(batchIds).size !== batchIds.length) {
    throw new ActionError("Each batch can only appear once on a supplier return.");
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const supplier = await tx.supplier.findUnique({
          where: { id: input.supplierId },
          select: { id: true, name: true, status: true },
        });

        if (!supplier) throw new ActionError("That supplier no longer exists.");
        if (supplier.status === "BLACKLISTED") {
          throw new ActionError(`${supplier.name} is blacklisted. Returns cannot be recorded.`);
        }

        const batches = await tx.stockBatch.findMany({
          where: { id: { in: batchIds } },
          select: {
            id: true,
            batchNumber: true,
            productId: true,
            supplierId: true,
            availableQty: true,
            unitCost: true,
            product: { select: { name: true, unit: true } },
          },
        });

        if (batches.length !== batchIds.length) {
          throw new ActionError("One of the selected batches no longer exists.");
        }

        const batchById = new Map(batches.map((batch) => [batch.id, batch]));
        let totalPesewas = 0;

        for (const item of input.items) {
          const batch = batchById.get(item.batchId);
          if (!batch) throw new ActionError("One of the selected batches no longer exists.");
          if (batch.supplierId !== supplier.id) {
            throw new ActionError(
              `Batch ${batch.batchNumber} was not supplied by ${supplier.name}.`,
            );
          }

          const quantity = round3(item.quantity);
          const available = round3(Number(batch.availableQty));
          if (quantity > available + 0.0005) {
            throw new ActionError(
              `Batch ${batch.batchNumber} only has ${available} ${batch.product.unit} left.`,
            );
          }

          totalPesewas += Math.round(toPesewas(batch.unitCost) * quantity);
        }

        const number = await nextDocumentNumber(tx, "purchase_return", "PRT");

        const created = await tx.supplierReturn.create({
          data: {
            number,
            supplierId: supplier.id,
            status: "DRAFT",
            reason: input.reason,
            total: money(totalPesewas),
            createdById: actor.id,
            items: {
              create: input.items.map((item) => {
                const batch = batchById.get(item.batchId)!;
                return {
                  batchId: batch.id,
                  productId: batch.productId,
                  quantity: round3(item.quantity).toFixed(3),
                  unitCost: batch.unitCost,
                };
              }),
            },
          },
          select: { id: true, number: true },
        });

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "supplier_return.created",
          entityType: "SupplierReturn",
          entityId: created.id,
          summary: `Drafted supplier return ${created.number} to ${supplier.name} for ${money(totalPesewas)}.`,
          changes: {
            reference: created.number,
            supplier: supplier.name,
            total: money(totalPesewas),
            batches: input.items.map((item) => ({
              batch: batchById.get(item.batchId)?.batchNumber,
              quantity: item.quantity,
            })),
          },
        });

        return { id: created.id, number: created.number, total: money(totalPesewas), supplierId: supplier.id };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError("Stock changed while the return was being drafted. Try again.");
    }
    throw error;
  }
}

export async function completeSupplierReturn(
  id: string,
  actor: CurrentUser,
): Promise<{ number: string; total: string; supplierId: string }> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const supplierReturn = await tx.supplierReturn.findUnique({
          where: { id },
          select: {
            id: true,
            number: true,
            status: true,
            total: true,
            supplier: { select: { id: true, name: true } },
            items: {
              select: {
                id: true,
                batchId: true,
                productId: true,
                quantity: true,
                unitCost: true,
                batch: {
                  select: {
                    batchNumber: true,
                    locationId: true,
                    status: true,
                    availableQty: true,
                  },
                },
              },
            },
          },
        });

        if (!supplierReturn) throw new ActionError("That supplier return no longer exists.");
        if (supplierReturn.status !== "DRAFT") {
          throw new ActionError(
            `Return ${supplierReturn.number} is ${supplierReturn.status.toLowerCase()} and can no longer be completed.`,
          );
        }

        const productIds = new Set<string>();
        let movementIndex = 0;

        for (const item of supplierReturn.items) {
          const quantity = round3(Number(item.quantity));
          const available = round3(Number(item.batch.availableQty));

          if (quantity > available + 0.0005) {
            throw new ActionError(
              `Batch ${item.batch.batchNumber} now has ${available} left, less than the ${quantity} on this return.`,
            );
          }

          const nextQty = round3(available - quantity);

          await tx.stockBatch.update({
            where: { id: item.batchId },
            data: {
              availableQty: nextQty.toFixed(3),
              ...(nextQty <= 0 ? { status: "DEPLETED" as const } : {}),
            },
          });

          movementIndex += 1;
          await tx.stockMovement.create({
            data: {
              reference: `${supplierReturn.number}-M${movementIndex}`,
              productId: item.productId,
              batchId: item.batchId,
              locationId: item.batch.locationId,
              type: "RETURN_OUT",
              quantityOut: quantity.toFixed(3),
              unitCost: item.unitCost,
              balanceAfter: nextQty.toFixed(3),
              sourceType: "SupplierReturn",
              sourceId: supplierReturn.id,
              reason: `Return ${supplierReturn.number} to ${supplierReturn.supplier.name}`,
              userId: actor.id,
            },
          });

          productIds.add(item.productId);
        }

        await tx.supplierReturn.update({
          where: { id },
          data: { status: "COMPLETED" },
        });

        for (const productId of productIds) {
          await revalueProduct(tx, productId);
        }

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "supplier_return.completed",
          entityType: "SupplierReturn",
          entityId: supplierReturn.id,
          summary: `Returned stock to ${supplierReturn.supplier.name} on ${supplierReturn.number} (${supplierReturn.total}).`,
          changes: {
            reference: supplierReturn.number,
            lines: supplierReturn.items.length,
          },
        });

        return {
          number: supplierReturn.number,
          total: supplierReturn.total.toString(),
          supplierId: supplierReturn.supplier.id,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 25_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError(
        "Stock changed while the return was being completed. Review the lines and try again.",
      );
    }
    throw error;
  }
}

export async function cancelSupplierReturn(
  id: string,
  actor: CurrentUser,
): Promise<{ number: string; supplierId: string }> {
  return prisma.$transaction(async (tx) => {
    const supplierReturn = await tx.supplierReturn.findUnique({
      where: { id },
      select: { id: true, number: true, status: true, supplierId: true },
    });

    if (!supplierReturn) throw new ActionError("That supplier return no longer exists.");
    if (supplierReturn.status !== "DRAFT") {
      throw new ActionError(
        `Only draft returns can be cancelled. ${supplierReturn.number} is ${supplierReturn.status.toLowerCase()}.`,
      );
    }

    await tx.supplierReturn.update({
      where: { id },
      data: { status: "CANCELLED" },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "supplier_return.cancelled",
      entityType: "SupplierReturn",
      entityId: supplierReturn.id,
      summary: `Cancelled draft supplier return ${supplierReturn.number}.`,
    });

    return { number: supplierReturn.number, supplierId: supplierReturn.supplierId };
  });
}
