import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma, type PaymentMethod } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import { userCan, type CurrentUser } from "@/lib/auth-session";
import { nextDocumentNumber } from "@/lib/document-number";
import {
  type GoodsReceiptInput,
  type PurchaseOrderInput,
  type SupplierInput,
  type SupplierPaymentInput,
} from "@/lib/validation/procurement";

const PESEWAS = 100;

function toPesewas(value: unknown): number {
  return Math.round(Number(value) * PESEWAS);
}

function toNumber(value: unknown): number {
  return Number(value ?? 0);
}

function money(pesewas: number): string {
  return (pesewas / PESEWAS).toFixed(2);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function todayUtc(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

function isSerializationFailure(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2034"
  );
}

// ---------------------------------------------------------------- suppliers

export type SupplierResult = { id: string; code: string; name: string };

export async function createSupplier(
  input: SupplierInput,
  actor: CurrentUser,
): Promise<SupplierResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.create({
        data: {
          code: input.code,
          name: input.name,
          contactName: input.contactName ?? null,
          phone: input.phone ?? null,
          email: input.email || null,
          address: input.address ?? null,
          city: input.city ?? null,
          region: input.region ?? null,
          supplierType: input.supplierType,
          paymentTermsDays: input.paymentTermsDays,
          tin: input.tin ?? null,
          status: input.status,
          notes: input.notes ?? null,
        },
        select: { id: true, code: true, name: true },
      });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "supplier.created",
        entityType: "Supplier",
        entityId: supplier.id,
        summary: `Added supplier ${supplier.name} (${supplier.code}).`,
        changes: { code: supplier.code, type: input.supplierType },
      });

      return supplier;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ActionError("That supplier code is already in use.");
    }
    throw error;
  }
}

export async function updateSupplier(
  id: string,
  input: SupplierInput,
  actor: CurrentUser,
): Promise<SupplierResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.supplier.findUnique({
        where: { id },
        select: { id: true, name: true, status: true },
      });

      if (!existing) throw new ActionError("That supplier no longer exists.");

      const supplier = await tx.supplier.update({
        where: { id },
        data: {
          code: input.code,
          name: input.name,
          contactName: input.contactName ?? null,
          phone: input.phone ?? null,
          email: input.email || null,
          address: input.address ?? null,
          city: input.city ?? null,
          region: input.region ?? null,
          supplierType: input.supplierType,
          paymentTermsDays: input.paymentTermsDays,
          tin: input.tin ?? null,
          status: input.status,
          notes: input.notes ?? null,
        },
        select: { id: true, code: true, name: true },
      });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "supplier.updated",
        entityType: "Supplier",
        entityId: supplier.id,
        summary: `Updated supplier ${supplier.name} (${supplier.code}).`,
        changes: {
          name: { from: existing.name, to: supplier.name },
          status: { from: existing.status, to: input.status },
        },
      });

      return supplier;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ActionError("That supplier code is already in use.");
    }
    throw error;
  }
}

export async function setSupplierStatus(
  id: string,
  status: "ACTIVE" | "INACTIVE" | "BLACKLISTED",
  actor: CurrentUser,
): Promise<{ name: string; status: string }> {
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.findUnique({
      where: { id },
      select: { name: true, status: true },
    });

    if (!supplier) throw new ActionError("That supplier no longer exists.");

    if (supplier.status === status) {
      return { name: supplier.name, status };
    }

    await tx.supplier.update({ where: { id }, data: { status } });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "supplier.status_changed",
      entityType: "Supplier",
      entityId: id,
      summary: `Changed supplier ${supplier.name} to ${status.toLowerCase()}.`,
      changes: { from: supplier.status, to: status },
    });

    return { name: supplier.name, status };
  });
}

// ------------------------------------------------------------ purchase orders

export type PurchaseOrderResult = { id: string; number: string; total: string };

async function assertSupplierCanTrade(
  tx: Prisma.TransactionClient,
  supplierId: string,
): Promise<{ name: string; paymentTermsDays: number }> {
  const supplier = await tx.supplier.findUnique({
    where: { id: supplierId },
    select: { name: true, status: true, paymentTermsDays: true },
  });

  if (!supplier) throw new ActionError("That supplier no longer exists.");
  if (supplier.status === "BLACKLISTED") {
    throw new ActionError(`${supplier.name} is blacklisted. New purchasing is blocked.`);
  }
  if (supplier.status !== "ACTIVE") {
    throw new ActionError(`${supplier.name} is inactive. Reactivate the supplier first.`);
  }

  return supplier;
}

/** Prices one order line in integer pesewas (quantity may be fractional). */
function lineTotalPesewas(quantity: number, unitCostPesewas: number): number {
  return Math.round(quantity * unitCostPesewas);
}

export async function createPurchaseOrder(
  input: PurchaseOrderInput,
  actor: CurrentUser,
): Promise<PurchaseOrderResult> {
  const orderDate = dateOnly(input.orderDate);
  if (Number.isNaN(orderDate.getTime())) {
    throw new ActionError("The order date is not valid.");
  }

  const expectedDate = input.expectedDate ? dateOnly(input.expectedDate) : null;
  if (expectedDate && Number.isNaN(expectedDate.getTime())) {
    throw new ActionError("The expected delivery date is not valid.");
  }
  if (expectedDate && expectedDate < orderDate) {
    throw new ActionError("The expected delivery date cannot be before the order date.");
  }

  return prisma.$transaction(async (tx) => {
    await assertSupplierCanTrade(tx, input.supplierId);

    const productIds = [...new Set(input.items.map((item) => item.productId))];
    if (productIds.length !== input.items.length) {
      throw new ActionError("Each product can only appear once. Increase the quantity instead.");
    }

    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, status: true },
    });

    if (products.length !== productIds.length) {
      throw new ActionError("One of the selected products no longer exists.");
    }

    for (const product of products) {
      if (product.status !== "ACTIVE") {
        throw new ActionError(`${product.name} is not active and cannot be ordered.`);
      }
    }

    const lines = input.items.map((item) => {
      const unitCostPesewas = toPesewas(item.unitCost);
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitCostPesewas,
        lineTotalPesewas: lineTotalPesewas(item.quantity, unitCostPesewas),
      };
    });

    const subtotalPesewas = lines.reduce((sum, line) => sum + line.lineTotalPesewas, 0);
    const number = await nextDocumentNumber(tx, "purchase_order", "PO");

    const order = await tx.purchaseOrder.create({
      data: {
        number,
        supplierId: input.supplierId,
        status: "DRAFT",
        orderDate,
        expectedDate,
        notes: input.notes ?? null,
        subtotal: money(subtotalPesewas),
        taxAmount: "0.00",
        total: money(subtotalPesewas),
        createdById: actor.id,
        items: {
          create: lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity.toFixed(3),
            unitCost: money(line.unitCostPesewas),
            lineTotal: money(line.lineTotalPesewas),
          })),
        },
      },
      select: { id: true, number: true, total: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "purchase_order.created",
      entityType: "PurchaseOrder",
      entityId: order.id,
      summary: `Created purchase order ${order.number} with ${lines.length} line${lines.length === 1 ? "" : "s"}.`,
      changes: { total: order.total.toString(), status: "DRAFT" },
    });

    return { id: order.id, number: order.number, total: order.total.toString() };
  });
}

export async function updatePurchaseOrder(
  id: string,
  input: PurchaseOrderInput,
  actor: CurrentUser,
): Promise<PurchaseOrderResult> {
  const orderDate = dateOnly(input.orderDate);
  if (Number.isNaN(orderDate.getTime())) {
    throw new ActionError("The order date is not valid.");
  }

  const expectedDate = input.expectedDate ? dateOnly(input.expectedDate) : null;
  if (expectedDate && Number.isNaN(expectedDate.getTime())) {
    throw new ActionError("The expected delivery date is not valid.");
  }
  if (expectedDate && expectedDate < orderDate) {
    throw new ActionError("The expected delivery date cannot be before the order date.");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.purchaseOrder.findUnique({
      where: { id },
      select: { number: true, status: true },
    });

    if (!existing) throw new ActionError("That purchase order no longer exists.");
    if (existing.status !== "DRAFT") {
      throw new ActionError("Only draft orders can be edited. Submit or cancel this order first.");
    }

    await assertSupplierCanTrade(tx, input.supplierId);

    const productIds = [...new Set(input.items.map((item) => item.productId))];
    if (productIds.length !== input.items.length) {
      throw new ActionError("Each product can only appear once. Increase the quantity instead.");
    }

    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, status: true },
    });

    if (products.length !== productIds.length) {
      throw new ActionError("One of the selected products no longer exists.");
    }

    for (const product of products) {
      if (product.status !== "ACTIVE") {
        throw new ActionError(`${product.name} is not active and cannot be ordered.`);
      }
    }

    const lines = input.items.map((item) => {
      const unitCostPesewas = toPesewas(item.unitCost);
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitCostPesewas,
        lineTotalPesewas: lineTotalPesewas(item.quantity, unitCostPesewas),
      };
    });

    const subtotalPesewas = lines.reduce((sum, line) => sum + line.lineTotalPesewas, 0);

    await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });

    const order = await tx.purchaseOrder.update({
      where: { id },
      data: {
        supplierId: input.supplierId,
        orderDate,
        expectedDate,
        notes: input.notes ?? null,
        subtotal: money(subtotalPesewas),
        taxAmount: "0.00",
        total: money(subtotalPesewas),
        items: {
          create: lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity.toFixed(3),
            unitCost: money(line.unitCostPesewas),
            lineTotal: money(line.lineTotalPesewas),
          })),
        },
      },
      select: { id: true, number: true, total: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "purchase_order.updated",
      entityType: "PurchaseOrder",
      entityId: id,
      summary: `Updated draft purchase order ${order.number}.`,
      changes: { total: order.total.toString() },
    });

    return { id: order.id, number: order.number, total: order.total.toString() };
  });
}

export async function submitPurchaseOrder(id: string, actor: CurrentUser): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const order = await tx.purchaseOrder.findUnique({
      where: { id },
      select: { number: true, status: true, _count: { select: { items: true } } },
    });

    if (!order) throw new ActionError("That purchase order no longer exists.");
    if (order.status !== "DRAFT") {
      throw new ActionError("Only draft orders can be submitted for approval.");
    }
    if (order._count.items === 0) {
      throw new ActionError("Add at least one line before submitting this order.");
    }

    await tx.purchaseOrder.update({
      where: { id },
      data: { status: "SUBMITTED", submittedAt: new Date() },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "purchase_order.submitted",
      entityType: "PurchaseOrder",
      entityId: id,
      summary: `Submitted purchase order ${order.number} for approval.`,
    });

    return order.number;
  });
}

export async function approvePurchaseOrder(id: string, actor: CurrentUser): Promise<string> {
  if (!userCan(actor, "purchase_order:approve")) {
    throw new ActionError("You do not have permission to approve purchase orders.");
  }

  return prisma.$transaction(async (tx) => {
    const order = await tx.purchaseOrder.findUnique({
      where: { id },
      select: { number: true, status: true },
    });

    if (!order) throw new ActionError("That purchase order no longer exists.");
    if (order.status !== "SUBMITTED") {
      throw new ActionError("Only orders awaiting approval can be approved.");
    }

    await tx.purchaseOrder.update({
      where: { id },
      data: { status: "APPROVED", approvedById: actor.id, approvedAt: new Date() },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "purchase_order.approved",
      entityType: "PurchaseOrder",
      entityId: id,
      summary: `Approved purchase order ${order.number}.`,
    });

    return order.number;
  });
}

export async function cancelPurchaseOrder(id: string, actor: CurrentUser): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const order = await tx.purchaseOrder.findUnique({
      where: { id },
      select: {
        number: true,
        status: true,
        _count: { select: { receipts: true } },
      },
    });

    if (!order) throw new ActionError("That purchase order no longer exists.");
    if (order.status === "CANCELLED") {
      throw new ActionError("That order is already cancelled.");
    }
    if (order.status === "RECEIVED") {
      throw new ActionError("Received orders cannot be cancelled.");
    }
    if (order._count.receipts > 0) {
      throw new ActionError("Goods have already been received against this order, so it cannot be cancelled.");
    }

    await tx.purchaseOrder.update({ where: { id }, data: { status: "CANCELLED" } });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "purchase_order.cancelled",
      entityType: "PurchaseOrder",
      entityId: id,
      summary: `Cancelled purchase order ${order.number}.`,
      changes: { from: order.status, to: "CANCELLED" },
    });

    return order.number;
  });
}

// ------------------------------------------------------------- goods receipt

export type ReceiveGoodsResult = {
  receiptId: string;
  number: string;
  purchaseOrderStatus: "PARTIALLY_RECEIVED" | "RECEIVED";
  invoiceNumber?: string;
};

type AcceptedLine = {
  purchaseOrderItemId: string;
  productId: string;
  productName: string;
  unit: string;
  received: number;
  rejected: number;
  accepted: number;
  batchNumber: string;
  manufacturingDate?: Date;
  expiryDate: Date;
  unitCostPesewas: number;
  sellingPricePesewas: number;
};

/**
 * Receives goods against an approved purchase order. Each accepted quantity
 * creates or tops up a batch, writes an immutable receipt movement, updates the
 * ordered quantity and revalues the product's weighted-average cost. An optional
 * supplier invoice is opened for the received value.
 */
export async function receiveGoods(
  input: GoodsReceiptInput,
  actor: CurrentUser,
): Promise<ReceiveGoodsResult> {
  const invoiceDate = input.invoiceDate ? dateOnly(input.invoiceDate) : todayUtc();

  if (Number.isNaN(invoiceDate.getTime())) {
    throw new ActionError("The invoice date is not valid.");
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const order = await tx.purchaseOrder.findUnique({
          where: { id: input.purchaseOrderId },
          include: {
            supplier: { select: { id: true, name: true, status: true, paymentTermsDays: true } },
            items: {
              include: {
                product: {
                  select: { id: true, name: true, unit: true, status: true },
                },
              },
            },
          },
        });

        if (!order) throw new ActionError("That purchase order no longer exists.");
        if (order.status !== "APPROVED" && order.status !== "PARTIALLY_RECEIVED") {
          throw new ActionError(
            "Only approved orders can be received. Submit and approve this order first.",
          );
        }
        if (order.supplier.status === "BLACKLISTED") {
          throw new ActionError(`${order.supplier.name} is blacklisted. Goods cannot be received.`);
        }
        if (order.supplier.status !== "ACTIVE") {
          throw new ActionError(`${order.supplier.name} is inactive. Reactivate the supplier first.`);
        }

        const location = await tx.stockLocation.findUnique({
          where: { id: input.locationId },
          select: { id: true, name: true, isActive: true },
        });

        if (!location || !location.isActive) {
          throw new ActionError("Choose an active stock location.");
        }

        const orderItems = new Map(order.items.map((item) => [item.id, item]));
        const seen = new Set<string>();
        const acceptedLines: AcceptedLine[] = [];
        const today = todayUtc();

        for (const line of input.lines) {
          if (seen.has(line.purchaseOrderItemId)) {
            throw new ActionError("Each order line can only be received once per delivery.");
          }
          seen.add(line.purchaseOrderItemId);

          const item = orderItems.get(line.purchaseOrderItemId);
          if (!item) {
            throw new ActionError("One of the receipt lines is not part of this purchase order.");
          }

          if (line.rejectedQuantity - line.quantity > 0.0005) {
            throw new ActionError(
              `Rejected quantity cannot exceed the received quantity of ${item.product.name}.`,
            );
          }

          const accepted = round3(line.quantity - line.rejectedQuantity);
          if (accepted <= 0) continue;

          const remaining = round3(toNumber(item.quantity) - toNumber(item.receivedQuantity));
          if (accepted - remaining > 0.0005) {
            throw new ActionError(
              `${item.product.name}: only ${remaining} ${item.product.unit} remain to be received on this order.`,
            );
          }

          const batchNumber = line.batchNumber?.trim();
          if (!batchNumber) {
            throw new ActionError(`Enter the batch number for ${item.product.name}.`);
          }

          if (!line.expiryDate) {
            throw new ActionError(`Enter the expiry date for batch ${batchNumber}.`);
          }

          const expiryDate = dateOnly(line.expiryDate);
          if (Number.isNaN(expiryDate.getTime())) {
            throw new ActionError(`The expiry date for batch ${batchNumber} is not valid.`);
          }
          if (expiryDate <= today) {
            throw new ActionError(
              `Batch ${batchNumber} (${item.product.name}) is expired and cannot be received.`,
            );
          }

          const manufacturingDate = line.manufacturingDate
            ? dateOnly(line.manufacturingDate)
            : undefined;

          if (manufacturingDate && Number.isNaN(manufacturingDate.getTime())) {
            throw new ActionError(`The manufacturing date for batch ${batchNumber} is not valid.`);
          }
          if (manufacturingDate && manufacturingDate >= expiryDate) {
            throw new ActionError(
              `The manufacturing date for batch ${batchNumber} must be before its expiry date.`,
            );
          }

          acceptedLines.push({
            purchaseOrderItemId: item.id,
            productId: item.product.id,
            productName: item.product.name,
            unit: item.product.unit,
            received: round3(line.quantity),
            rejected: round3(line.rejectedQuantity),
            accepted,
            batchNumber,
            manufacturingDate,
            expiryDate,
            unitCostPesewas: toPesewas(line.unitCost),
            sellingPricePesewas: toPesewas(line.sellingPrice),
          });
        }

        if (acceptedLines.length === 0) {
          throw new ActionError("Enter a received quantity for at least one line.");
        }

        const number = await nextDocumentNumber(tx, "goods_receipt", "GRN");

        const receipt = await tx.goodsReceipt.create({
          data: {
            number,
            purchaseOrderId: order.id,
            supplierId: order.supplierId,
            status: "COMPLETED",
            invoiceNumber: input.invoiceNumber || null,
            invoiceDate: input.invoiceNumber ? invoiceDate : null,
            notes: input.notes ?? null,
            receivedById: actor.id,
          },
          select: { id: true },
        });

        const affectedProducts = new Set<string>();
        let goodsValuePesewas = 0;

        for (const line of acceptedLines) {
          const existing = await tx.stockBatch.findUnique({
            where: {
              productId_batchNumber_expiryDate_locationId: {
                productId: line.productId,
                batchNumber: line.batchNumber,
                expiryDate: line.expiryDate,
                locationId: location.id,
              },
            },
            select: {
              id: true,
              status: true,
              availableQty: true,
              unitCost: true,
            },
          });

          let batchId: string;

          if (existing) {
            if (existing.status !== "ACTIVE") {
              throw new ActionError(
                `Batch ${line.batchNumber} is ${existing.status.toLowerCase()} and cannot receive more stock.`,
              );
            }

            const oldQty = toNumber(existing.availableQty);
            const oldCostPesewas = toPesewas(existing.unitCost);
            const weightedCostPesewas =
              oldQty + line.accepted > 0
                ? Math.round(
                    (oldQty * oldCostPesewas + line.accepted * line.unitCostPesewas) /
                      (oldQty + line.accepted),
                  )
                : line.unitCostPesewas;

            const updated = await tx.stockBatch.update({
              where: { id: existing.id },
              data: {
                receivedQty: { increment: line.accepted },
                availableQty: { increment: line.accepted },
                unitCost: money(weightedCostPesewas),
                sellingPrice: money(line.sellingPricePesewas),
              },
              select: { id: true, availableQty: true },
            });

            batchId = updated.id;
          } else {
            const created = await tx.stockBatch.create({
              data: {
                batchNumber: line.batchNumber,
                productId: line.productId,
                supplierId: order.supplierId,
                locationId: location.id,
                manufacturingDate: line.manufacturingDate,
                expiryDate: line.expiryDate,
                receivedQty: line.accepted,
                availableQty: line.accepted,
                unitCost: money(line.unitCostPesewas),
                sellingPrice: money(line.sellingPricePesewas),
                status: "ACTIVE",
                notes: `Received on ${number}`,
                createdById: actor.id,
              },
              select: { id: true },
            });

            batchId = created.id;
          }

          await tx.goodsReceiptItem.create({
            data: {
              goodsReceiptId: receipt.id,
              productId: line.productId,
              purchaseOrderItemId: line.purchaseOrderItemId,
              batchNumber: line.batchNumber,
              manufacturingDate: line.manufacturingDate,
              expiryDate: line.expiryDate,
              quantity: line.received.toFixed(3),
              rejectedQuantity: line.rejected.toFixed(3),
              unitCost: money(line.unitCostPesewas),
              sellingPrice: money(line.sellingPricePesewas),
              locationId: location.id,
              batchId,
            },
          });

          const movementReference = await nextDocumentNumber(tx, "stock_in", "STK");

          const updatedBatch = await tx.stockBatch.findUniqueOrThrow({
            where: { id: batchId },
            select: { availableQty: true },
          });

          await tx.stockMovement.create({
            data: {
              reference: movementReference,
              productId: line.productId,
              batchId,
              locationId: location.id,
              type: "RECEIPT",
              quantityIn: line.accepted,
              balanceAfter: updatedBatch.availableQty,
              unitCost: money(line.unitCostPesewas),
              sourceType: "GoodsReceipt",
              sourceId: receipt.id,
              reason: `Received against ${order.number}`,
              userId: actor.id,
            },
          });

          await tx.purchaseOrderItem.update({
            where: { id: line.purchaseOrderItemId },
            data: { receivedQuantity: { increment: line.accepted } },
          });

          affectedProducts.add(line.productId);
          goodsValuePesewas += Math.round(line.accepted * line.unitCostPesewas);
        }

        const refreshedItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: order.id },
          select: { quantity: true, receivedQuantity: true },
        });

        const fullyReceived = refreshedItems.every(
          (item) =>
            round3(toNumber(item.receivedQuantity)) >= round3(toNumber(item.quantity)),
        );

        const purchaseOrderStatus = fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";

        await tx.purchaseOrder.update({
          where: { id: order.id },
          data: { status: purchaseOrderStatus },
        });

        for (const productId of affectedProducts) {
          const average = await tx.$queryRaw<{ avg: string | null }[]>`
            SELECT (SUM("availableQty" * "unitCost") / NULLIF(SUM("availableQty"), 0))::text AS avg
            FROM "StockBatch"
            WHERE "productId" = ${productId}
              AND status = 'ACTIVE'
              AND "expiryDate" > CURRENT_DATE
          `;

          const weightedAveragePesewas = toPesewas(average[0]?.avg ?? "0");
          if (weightedAveragePesewas > 0) {
            await tx.product.update({
              where: { id: productId },
              data: { purchasePrice: money(weightedAveragePesewas) },
            });
          }
        }

        let invoiceNumber: string | undefined;

        if (input.invoiceNumber) {
          const dueDate = new Date(invoiceDate);
          dueDate.setUTCDate(dueDate.getUTCDate() + order.supplier.paymentTermsDays);

          try {
            await tx.supplierInvoice.create({
              data: {
                number: input.invoiceNumber,
                supplierId: order.supplierId,
                purchaseOrderId: order.id,
                issueDate: invoiceDate,
                dueDate,
                amount: money(goodsValuePesewas),
                status: "OPEN",
                notes: `Goods receipt ${number}`,
              },
            });
            invoiceNumber = input.invoiceNumber;
          } catch (error) {
            if (isUniqueViolation(error)) {
              throw new ActionError(
                `Invoice ${input.invoiceNumber} is already recorded for ${order.supplier.name}.`,
              );
            }
            throw error;
          }
        }

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "goods_receipt.completed",
          entityType: "GoodsReceipt",
          entityId: receipt.id,
          summary: `Received ${acceptedLines.length} line${acceptedLines.length === 1 ? "" : "s"} against ${order.number} from ${order.supplier.name}.`,
          changes: {
            purchaseOrder: order.number,
            purchaseOrderStatus,
            value: money(goodsValuePesewas),
            invoiceNumber: invoiceNumber ?? null,
            location: location.name,
          },
        });

        return {
          receiptId: receipt.id,
          number,
          purchaseOrderStatus,
          invoiceNumber,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 25_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError(
        "Stock changed while this delivery was being recorded. Check the remaining quantities and try again.",
      );
    }
    throw error;
  }
}

// --------------------------------------------------------- supplier payments

export type SupplierPaymentResult = {
  reference: string;
  status: "PAID" | "PARTIALLY_PAID";
  outstanding: string;
};

export async function recordSupplierPayment(
  input: SupplierPaymentInput,
  actor: CurrentUser,
): Promise<SupplierPaymentResult> {
  const paidAt = input.paidAt ? dateOnly(input.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime())) {
    throw new ActionError("The payment date is not valid.");
  }

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.supplierInvoice.findUnique({
      where: { id: input.invoiceId },
      select: {
        id: true,
        number: true,
        supplierId: true,
        amount: true,
        amountPaid: true,
        status: true,
        supplier: { select: { name: true } },
      },
    });

    if (!invoice) throw new ActionError("That supplier invoice no longer exists.");
    if (invoice.status === "CANCELLED") {
      throw new ActionError("Cancelled invoices cannot be paid.");
    }

    const amountPesewas = toPesewas(input.amount);
    const totalPesewas = toPesewas(invoice.amount);
    const paidPesewas = toPesewas(invoice.amountPaid);
    const outstandingPesewas = totalPesewas - paidPesewas;

    if (amountPesewas <= 0) {
      throw new ActionError("Enter an amount greater than zero.");
    }
    if (outstandingPesewas <= 0) {
      throw new ActionError(`${invoice.number} is already fully paid.`);
    }
    if (amountPesewas > outstandingPesewas) {
      throw new ActionError(
        `The outstanding balance on ${invoice.number} is ${money(outstandingPesewas)}.`,
      );
    }

    const reference = await nextDocumentNumber(tx, "payment", "PAY");

    const payment = await tx.supplierPayment.create({
      data: {
        reference,
        supplierId: invoice.supplierId,
        amount: money(amountPesewas),
        method: input.method as PaymentMethod,
        paidAt,
        notes: input.notes ?? null,
        recordedById: actor.id,
      },
      select: { id: true },
    });

    await tx.supplierPaymentAllocation.create({
      data: {
        paymentId: payment.id,
        invoiceId: invoice.id,
        amount: money(amountPesewas),
      },
    });

    const newPaidPesewas = paidPesewas + amountPesewas;
    const status = newPaidPesewas >= totalPesewas ? "PAID" : "PARTIALLY_PAID";

    await tx.supplierInvoice.update({
      where: { id: invoice.id },
      data: { amountPaid: money(newPaidPesewas), status },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "supplier_payment.recorded",
      entityType: "SupplierInvoice",
      entityId: invoice.id,
      summary: `Paid ${money(amountPesewas)} to ${invoice.supplier.name} against ${invoice.number}.`,
      changes: {
        reference,
        method: input.method,
        status,
        outstanding: money(totalPesewas - newPaidPesewas),
      },
    });

    return {
      reference,
      status,
      outstanding: money(totalPesewas - newPaidPesewas),
    };
  });
}
