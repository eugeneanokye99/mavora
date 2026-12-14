import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma, type PaymentMethod, type SaleStatus } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import { userCan, type CurrentUser } from "@/lib/auth-session";
import { nextDocumentNumber } from "@/lib/document-number";
import { saleCheckoutSchema, type SaleCheckoutInput } from "@/lib/validation/sale";

export { saleCheckoutSchema };
export type { SaleCheckoutInput };

const PESEWAS = 100;

/** Money is held as integer pesewas inside the domain and stored as Decimal(12,2). */
function toPesewas(value: unknown): number {
  return Math.round(Number(value) * PESEWAS);
}

function money(pesewas: number): string {
  return (pesewas / PESEWAS).toFixed(2);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function startOfTodayUtc(): Date {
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

type Allocation = {
  batchId: string;
  locationId: string;
  quantity: number;
  balanceAfter: number;
  unitPricePesewas: number;
  unitCostPesewas: number;
};

type SaleLine = {
  productId: string;
  description: string;
  quantity: number;
  unitPricePesewas: number;
  unitCostPesewas: number;
  grossPesewas: number;
  discountPesewas: number;
  lineTotalPesewas: number;
  allocations: Allocation[];
};

export type CheckoutResult = {
  saleId: string;
  number: string;
  total: string;
  changeDue: string;
  balanceDue: string;
  prescriptionId: string | null;
  patientId: string | null;
};

/**
 * Completes a counter sale: FEFO batch allocation, immutable stock movements,
 * split payments, prescription gating and credit checks, all in one serializable
 * transaction. VAT is not charged yet (prices are treated as VAT-inclusive).
 */
export async function checkoutSale(
  input: SaleCheckoutInput,
  actor: CurrentUser,
): Promise<CheckoutResult> {
  if (input.items.length === 0) {
    throw new ActionError("Add at least one item to the sale.");
  }

  const seenProducts = new Set<string>();
  for (const item of input.items) {
    if (seenProducts.has(item.productId)) {
      throw new ActionError("Each product should appear once. Change its quantity instead of adding it twice.");
    }
    seenProducts.add(item.productId);
  }

  const today = startOfTodayUtc();
  const canDiscount = userCan(actor, "sale:discount");
  const canOverrideDiscount = userCan(actor, "sale:discount:override");
  const canSellOnCredit = userCan(actor, "sale:credit");

  try {
    return await prisma.$transaction(
      async (tx) => {
        const profile = await tx.pharmacyProfile.findUnique({
          where: { id: "default" },
          select: { discountApprovalPercent: true },
        });
        const discountLimitPercent = Number(profile?.discountApprovalPercent ?? 10);

        const productIds = input.items.map((item) => item.productId);
        const products = await tx.product.findMany({
          where: { id: { in: productIds } },
          select: {
            id: true,
            name: true,
            unit: true,
            status: true,
            prescriptionClass: true,
          },
        });

        if (products.length !== productIds.length) {
          throw new ActionError("A product in the cart no longer exists. Remove it and try again.");
        }

        const productById = new Map(products.map((product) => [product.id, product]));

        const customer = input.customerId
          ? await tx.customer.findUnique({
              where: { id: input.customerId },
              select: {
                id: true,
                name: true,
                isActive: true,
                creditLimit: true,
                balance: true,
              },
            })
          : null;

        if (input.customerId && (!customer || !customer.isActive)) {
          throw new ActionError("Choose an active customer.");
        }

        if (input.patientId) {
          const patient = await tx.patient.findUnique({
            where: { id: input.patientId },
            select: { id: true },
          });
          if (!patient) throw new ActionError("That patient record no longer exists.");
        }

        const prescription = input.prescriptionId
          ? await tx.prescription.findUnique({
              where: { id: input.prescriptionId },
              select: {
                id: true,
                reference: true,
                status: true,
                patientId: true,
                prescriberName: true,
                patient: { select: { firstName: true, lastName: true } },
                items: {
                  select: {
                    id: true,
                    productId: true,
                    quantityPrescribed: true,
                    quantityDispensed: true,
                  },
                },
              },
            })
          : null;

        if (input.prescriptionId && !prescription) {
          throw new ActionError("That prescription no longer exists.");
        }

        // A prescription can be dispensed across several sales, so an existing
        // linked sale is not a blocker. Per-item prescribed quantities still
        // cap how much can leave the shelf in total.

        // Pharmacy-only medicines may be sold without a prescription in a
        // registered pharmacy; only prescription-only and controlled products
        // need a linked prescription.
        const rxRequired = products.filter(
          (product) =>
            product.prescriptionClass === "PRESCRIPTION_ONLY" ||
            product.prescriptionClass === "CONTROLLED",
        );

        if (prescription && rxRequired.length === 0) {
          throw new ActionError(
            "This cart has no prescription-only items. Remove the prescription link before charging.",
          );
        }

        if (rxRequired.length > 0) {
          if (!prescription) {
            throw new ActionError(
              `${rxRequired[0].name} requires a prescription. Link one before charging.`,
            );
          }

          if (
            !["RECEIVED", "VERIFIED", "PARTIALLY_DISPENSED"].includes(prescription.status)
          ) {
            throw new ActionError(
              `Prescription ${prescription.reference} is ${prescription.status
                .toLowerCase()
                .replaceAll("_", " ")} and cannot be dispensed.`,
            );
          }

          const prescribedProductIds = new Set(
            prescription.items.map((item) => item.productId),
          );
          const missing = rxRequired.find((product) => !prescribedProductIds.has(product.id));
          if (missing) {
            throw new ActionError(
              `${missing.name} is not on prescription ${prescription.reference}.`,
            );
          }
        }

        const controlled = products.filter(
          (product) => product.prescriptionClass === "CONTROLLED",
        );
        const rxRequiredIds = new Set(rxRequired.map((product) => product.id));

        if (controlled.length > 0) {
          const professional = await tx.professionalProfile.findUnique({
            where: { userId: actor.id },
            select: { professionalType: true, isActive: true },
          });
          const isPharmacist =
            professional !== null &&
            professional.professionalType === "PHARMACIST" &&
            professional.isActive;

          if (!isPharmacist || !userCan(actor, "prescription:dispense")) {
            throw new ActionError(
              "Only a registered pharmacist can dispense controlled medicines.",
            );
          }
          if (!prescription || !["VERIFIED", "PARTIALLY_DISPENSED"].includes(prescription.status)) {
            throw new ActionError(
              "A pharmacist must verify the prescription before controlled medicines are dispensed.",
            );
          }
        }

        const lines: SaleLine[] = [];

        for (const item of input.items) {
          const product = productById.get(item.productId);
          if (!product) {
            throw new ActionError("A product in the cart no longer exists.");
          }
          if (product.status !== "ACTIVE") {
            throw new ActionError(`${product.name} is not available for sale.`);
          }

          const quantity = round3(item.quantity);
          if (quantity <= 0) {
            throw new ActionError(`Enter a quantity for ${product.name}.`);
          }

          const rxItem = prescription?.items.find(
            (entry) => entry.productId === product.id,
          );

          if (rxItem) {
            const rxRemaining = round3(
              Number(rxItem.quantityPrescribed) - Number(rxItem.quantityDispensed),
            );
            if (round3(quantity - rxRemaining) > 0) {
              throw new ActionError(
                `Prescription ${prescription?.reference} only allows ${rxRemaining} more ${product.unit} of ${product.name}.`,
              );
            }
          }

          const batches = await tx.stockBatch.findMany({
            where: {
              productId: product.id,
              status: "ACTIVE",
              availableQty: { gt: 0 },
              expiryDate: { gt: today },
              location: { isSellable: true, isActive: true },
            },
            orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }, { id: "asc" }],
            select: {
              id: true,
              locationId: true,
              availableQty: true,
              unitCost: true,
              sellingPrice: true,
            },
          });

          const availableQty = batches.reduce(
            (sum, batch) => sum + Number(batch.availableQty),
            0,
          );

          if (availableQty + 0.0005 < quantity) {
            throw new ActionError(
              `Only ${round3(availableQty)} ${product.unit} of ${product.name} are available for sale.`,
            );
          }

          let remaining = quantity;
          const allocations: Allocation[] = [];

          for (const batch of batches) {
            if (remaining <= 0.0005) break;

            const batchQty = Number(batch.availableQty);
            const take = round3(Math.min(remaining, batchQty));
            if (take <= 0) continue;

            allocations.push({
              batchId: batch.id,
              locationId: batch.locationId,
              quantity: take,
              balanceAfter: round3(batchQty - take),
              unitPricePesewas: toPesewas(batch.sellingPrice),
              unitCostPesewas: toPesewas(batch.unitCost),
            });

            remaining = round3(remaining - take);
          }

          if (remaining > 0.0005) {
            throw new ActionError(
              `Stock for ${product.name} changed while the sale was being prepared. Try again.`,
            );
          }

          const grossPesewas = allocations.reduce(
            (sum, allocation) =>
              sum + Math.round(allocation.quantity * allocation.unitPricePesewas),
            0,
          );
          const unitCostPesewas = allocations.reduce(
            (sum, allocation) =>
              sum + Math.round(allocation.quantity * allocation.unitCostPesewas),
            0,
          );

          const discountPesewas = toPesewas(item.discount ?? 0);
          if (discountPesewas > grossPesewas) {
            throw new ActionError(
              `The discount for ${product.name} is more than the line total.`,
            );
          }
          if (discountPesewas > 0) {
            if (!canDiscount) {
              throw new ActionError("You do not have permission to apply discounts.");
            }
            const percent = (discountPesewas / grossPesewas) * 100;
            if (percent > discountLimitPercent + 0.0001 && !canOverrideDiscount) {
              throw new ActionError(
                `The discount on ${product.name} is ${percent.toFixed(1)}% — above the ${discountLimitPercent}% approval limit.`,
              );
            }
          }

          lines.push({
            productId: product.id,
            description: product.name,
            quantity,
            unitPricePesewas: Math.max(0, Math.round(grossPesewas / quantity)),
            unitCostPesewas: Math.max(0, Math.round(unitCostPesewas / quantity)),
            grossPesewas,
            discountPesewas,
            lineTotalPesewas: grossPesewas - discountPesewas,
            allocations,
          });
        }

        const subtotalPesewas = lines.reduce((sum, line) => sum + line.grossPesewas, 0);
        const discountTotalPesewas = lines.reduce(
          (sum, line) => sum + line.discountPesewas,
          0,
        );
        const totalPesewas = subtotalPesewas - discountTotalPesewas;

        if (totalPesewas <= 0) {
          throw new ActionError("The sale total must be greater than zero.");
        }

        const tenderedPesewas = input.payments.reduce(
          (sum, payment) => sum + toPesewas(payment.amount),
          0,
        );
        const nonCashPesewas = input.payments
          .filter((payment) => payment.method !== "CASH")
          .reduce((sum, payment) => sum + toPesewas(payment.amount), 0);

        if (nonCashPesewas > totalPesewas) {
          throw new ActionError(
            "Non-cash payments cannot be more than the sale total. Reduce the amount.",
          );
        }

        let status: SaleStatus = "COMPLETED";
        let balancePesewas = 0;
        const shortfallPesewas = totalPesewas - tenderedPesewas;

        if (shortfallPesewas > 0) {
          if (!canSellOnCredit) {
            throw new ActionError(
              "This sale is not fully paid. You do not have permission to sell on credit.",
            );
          }
          if (!customer) {
            throw new ActionError(
              "Choose a customer before selling on credit.",
            );
          }

          const creditLimitPesewas = toPesewas(customer.creditLimit);
          const outstandingPesewas = toPesewas(customer.balance);

          if (creditLimitPesewas <= 0) {
            throw new ActionError(
              `${customer.name} has no credit limit. Collect payment in full.`,
            );
          }
          if (outstandingPesewas + shortfallPesewas > creditLimitPesewas) {
            throw new ActionError(
              `${customer.name} does not have enough credit for this sale. Collect payment in full or reduce the total.`,
            );
          }

          status = "CREDIT";
          balancePesewas = shortfallPesewas;
        }

        const saleNumber = await nextDocumentNumber(tx, "sale", "SAL");

        const sale = await tx.sale.create({
          data: {
            number: saleNumber,
            customerId: customer?.id ?? null,
            patientId: prescription?.patientId ?? input.patientId ?? null,
            prescriptionId: prescription?.id ?? null,
            cashierId: actor.id,
            status,
            subtotal: money(subtotalPesewas),
            discountTotal: money(discountTotalPesewas),
            taxTotal: "0.00",
            total: money(totalPesewas),
            amountPaid: money(tenderedPesewas),
            balanceDue: money(balancePesewas),
            notes: input.notes || null,
          },
          select: { id: true, number: true },
        });

        let movementIndex = 0;

        for (const line of lines) {
          const saleItem = await tx.saleItem.create({
            data: {
              saleId: sale.id,
              productId: line.productId,
              description: line.description,
              quantity: line.quantity.toFixed(3),
              unitPrice: money(line.unitPricePesewas),
              discountAmount: money(line.discountPesewas),
              lineTotal: money(line.lineTotalPesewas),
              unitCost: money(line.unitCostPesewas),
            },
            select: { id: true },
          });

          await tx.saleItemBatch.createMany({
            data: line.allocations.map((allocation) => ({
              saleItemId: saleItem.id,
              batchId: allocation.batchId,
              quantity: allocation.quantity.toFixed(3),
              unitCost: money(allocation.unitCostPesewas),
              unitPrice: money(allocation.unitPricePesewas),
            })),
          });

          for (const allocation of line.allocations) {
            movementIndex += 1;

            await tx.stockBatch.update({
              where: { id: allocation.batchId },
              data: {
                availableQty: allocation.balanceAfter.toFixed(3),
                ...(allocation.balanceAfter <= 0
                  ? { status: "DEPLETED" as const }
                  : {}),
              },
            });

            await tx.stockMovement.create({
              data: {
                reference: `${sale.number}-M${movementIndex}`,
                productId: line.productId,
                batchId: allocation.batchId,
                locationId: allocation.locationId,
                type: "SALE",
                quantityOut: allocation.quantity.toFixed(3),
                unitCost: money(allocation.unitCostPesewas),
                balanceAfter: allocation.balanceAfter.toFixed(3),
                sourceType: "Sale",
                sourceId: sale.id,
                reason: `Sale ${sale.number}`,
                userId: actor.id,
              },
            });
          }

          const rxItem =
            prescription && rxRequiredIds.has(line.productId)
              ? prescription.items.find((entry) => entry.productId === line.productId)
              : undefined;

          if (prescription && rxItem) {
            for (const allocation of line.allocations) {
              await tx.dispensingRecord.create({
                data: {
                  prescriptionId: prescription.id,
                  prescriptionItemId: rxItem.id,
                  batchId: allocation.batchId,
                  quantity: allocation.quantity.toFixed(3),
                  dispensedById: actor.id,
                  saleId: sale.id,
                },
              });
            }

            await tx.prescriptionItem.update({
              where: { id: rxItem.id },
              data: { quantityDispensed: { increment: line.quantity.toFixed(3) } },
            });
          }

          const product = productById.get(line.productId);
          if (
            product?.prescriptionClass === "CONTROLLED" &&
            prescription &&
            prescription.status !== "RECEIVED"
          ) {
            for (const allocation of line.allocations) {
              await tx.restrictedMedicineRegister.create({
                data: {
                  productId: line.productId,
                  batchId: allocation.batchId,
                  prescriptionId: prescription.id,
                  saleId: sale.id,
                  quantity: allocation.quantity.toFixed(3),
                  patientName: `${prescription.patient.firstName} ${prescription.patient.lastName}`,
                  prescriberName: prescription.prescriberName,
                  dispensedById: actor.id,
                },
              });
            }
          }
        }

        if (prescription) {
          const fullyDispensed = prescription.items.every((item) => {
            const sold = lines.find((line) => line.productId === item.productId);
            const remaining = round3(
              Number(item.quantityPrescribed) -
                Number(item.quantityDispensed) -
                (sold?.quantity ?? 0),
            );
            return remaining <= 0;
          });

          await tx.prescription.update({
            where: { id: prescription.id },
            data: { status: fullyDispensed ? "DISPENSED" : "PARTIALLY_DISPENSED" },
          });
        }

        let remainingToApply = totalPesewas - balancePesewas;

        // Apply mobile money / card / transfer before cash so that any cash
        // handed over in excess is treated as change, never as a second tender.
        const paymentLines = [...input.payments].sort(
          (a, b) => Number(a.method === "CASH") - Number(b.method === "CASH"),
        );

        for (const payment of paymentLines) {
          const tendered = toPesewas(payment.amount);
          if (tendered <= 0 || remainingToApply <= 0) continue;

          // Record only the part of the tender that settles the sale; any cash
          // handed back as change is not revenue and gets no Payment row.
          const applied = Math.min(tendered, remainingToApply);
          remainingToApply -= applied;

          const reference = await nextDocumentNumber(tx, "payment", "PAY");
          await tx.payment.create({
            data: {
              reference,
              saleId: sale.id,
              customerId: customer?.id ?? null,
              method: payment.method as PaymentMethod,
              amount: money(applied),
              status: "CONFIRMED",
              providerReference: payment.reference || null,
              recordedById: actor.id,
            },
          });
        }

        if (balancePesewas > 0 && customer) {
          await tx.customer.update({
            where: { id: customer.id },
            data: { balance: { increment: money(balancePesewas) } },
          });
        }

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "sale.completed",
          entityType: "Sale",
          entityId: sale.id,
          summary: `Sale ${sale.number} completed for GH₵${money(totalPesewas)} across ${lines.length} line${lines.length === 1 ? "" : "s"}${
            balancePesewas > 0 ? `, GH₵${money(balancePesewas)} on credit` : ""
          }.`,
          changes: {
            number: sale.number,
            total: money(totalPesewas),
            discountTotal: money(discountTotalPesewas),
            paymentMethods: input.payments
              .filter((payment) => toPesewas(payment.amount) > 0)
              .map((payment) => payment.method),
            creditBalance: money(balancePesewas),
            prescription: prescription?.reference ?? null,
          },
        });

        return {
          saleId: sale.id,
          number: sale.number,
          total: money(totalPesewas),
          changeDue: money(Math.max(0, tenderedPesewas - totalPesewas)),
          balanceDue: money(balancePesewas),
          prescriptionId: prescription?.id ?? null,
          patientId: prescription?.patientId ?? input.patientId ?? null,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError(
        "Stock changed while this sale was being completed. Check the cart and try again.",
      );
    }
    throw error;
  }
}
