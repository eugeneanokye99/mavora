import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma, type PaymentMethod } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth-session";
import { nextDocumentNumber } from "@/lib/document-number";
import type { CustomerInput, CustomerPaymentInput } from "@/lib/validation/customer";

const PESEWAS = 100;

function toPesewas(value: unknown): number {
  return Math.round(Number(value) * PESEWAS);
}

function money(pesewas: number): string {
  return (pesewas / PESEWAS).toFixed(2);
}

function isSerializationFailure(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2034"
  );
}

function todayUtc(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function parsePaymentDate(value: string | undefined): Date {
  if (!value) return new Date();

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new ActionError("Choose a valid payment date.");
  }
  if (parsed > todayUtc()) {
    throw new ActionError("Payments cannot be dated in the future.");
  }

  // "Today" means now, so the payment sorts after today's sales in the ledger.
  if (parsed.getTime() === todayUtc().getTime()) return new Date();

  return parsed;
}

export type CustomerResult = { id: string; number: string; name: string };

/**
 * Allocates the next `CUS-0013` number. The counter is caught up to the
 * highest number already in the table so seeded and imported customers never
 * collide with newly registered ones.
 */
async function nextCustomerNumber(tx: Prisma.TransactionClient): Promise<string> {
  await tx.$executeRaw`
    INSERT INTO "DocumentCounter" ("key", "prefix", "nextValue", "updatedAt")
    VALUES ('customer', 'CUS', 1, NOW())
    ON CONFLICT ("key") DO NOTHING
  `;

  await tx.$executeRaw`
    UPDATE "DocumentCounter"
    SET "nextValue" = GREATEST(
          "nextValue",
          COALESCE((
            SELECT MAX(SUBSTRING("number" FROM 5)::int)
            FROM "Customer"
            WHERE "number" ~ '^CUS-[0-9]+$'
          ), 0) + 1
        ),
        "updatedAt" = NOW()
    WHERE "key" = 'customer'
  `;

  const rows = await tx.$queryRaw<{ nextValue: number }[]>`
    UPDATE "DocumentCounter"
    SET "nextValue" = "nextValue" + 1, "updatedAt" = NOW()
    WHERE "key" = 'customer'
    RETURNING "nextValue"
  `;

  const counter = rows[0];
  if (!counter) {
    throw new ActionError("A customer number could not be allocated. Try again.");
  }

  return `CUS-${String(counter.nextValue - 1).padStart(4, "0")}`;
}

export async function createCustomer(
  input: CustomerInput,
  actor: CurrentUser,
): Promise<CustomerResult> {
  return prisma.$transaction(async (tx) => {
    const number = await nextCustomerNumber(tx);

    const customer = await tx.customer.create({
      data: {
        number,
        name: input.name,
        phone: input.phone ?? null,
        email: input.email || null,
        address: input.address ?? null,
        category: input.category,
        creditLimit: input.creditLimit.toFixed(2),
        nhisNumber: input.nhisNumber ?? null,
        notes: input.notes ?? null,
      },
      select: { id: true, number: true, name: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "customer.created",
      entityType: "Customer",
      entityId: customer.id,
      summary: `Added customer ${customer.name} (${customer.number}).`,
      changes: {
        number: customer.number,
        category: input.category,
        creditLimit: input.creditLimit.toFixed(2),
      },
    });

    return customer;
  });
}

export async function updateCustomer(
  id: string,
  input: CustomerInput,
  actor: CurrentUser,
): Promise<CustomerResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findUnique({
      where: { id },
      select: { number: true, name: true, creditLimit: true, category: true },
    });

    if (!existing) throw new ActionError("That customer no longer exists.");

    const customer = await tx.customer.update({
      where: { id },
      data: {
        name: input.name,
        phone: input.phone ?? null,
        email: input.email || null,
        address: input.address ?? null,
        category: input.category,
        creditLimit: input.creditLimit.toFixed(2),
        nhisNumber: input.nhisNumber ?? null,
        notes: input.notes ?? null,
      },
      select: { id: true, number: true, name: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "customer.updated",
      entityType: "Customer",
      entityId: id,
      summary: `Updated customer ${customer.name} (${customer.number}).`,
      changes: {
        name: { from: existing.name, to: customer.name },
        category: { from: existing.category, to: input.category },
        creditLimit: {
          from: existing.creditLimit.toString(),
          to: input.creditLimit.toFixed(2),
        },
      },
    });

    return customer;
  });
}

export type CustomerStatusResult = { name: string; isActive: boolean };

export async function setCustomerStatus(
  id: string,
  isActive: boolean,
  actor: CurrentUser,
): Promise<CustomerStatusResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findUnique({
      where: { id },
      select: { name: true, isActive: true, balance: true },
    });

    if (!existing) throw new ActionError("That customer no longer exists.");
    if (existing.isActive === isActive) {
      throw new ActionError(
        `${existing.name} is already ${isActive ? "active" : "inactive"}.`,
      );
    }

    const customer = await tx.customer.update({
      where: { id },
      data: { isActive },
      select: { name: true, isActive: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: isActive ? "customer.reactivated" : "customer.deactivated",
      entityType: "Customer",
      entityId: id,
      summary: `${isActive ? "Reactivated" : "Deactivated"} customer ${customer.name}.`,
      changes: {
        outstandingBalance: existing.balance.toString(),
      },
    });

    return customer;
  });
}

/**
 * Records a payment against a customer's outstanding credit. Account
 * payments (no sale) reduce the running balance exactly like the unpaid part
 * of a sale increased it. Overpayment is rejected so the balance never turns
 * into a negative number.
 */
export async function recordCustomerPayment(
  input: CustomerPaymentInput,
  actor: CurrentUser,
): Promise<{ reference: string; balance: string; saleIds: string[] }> {
  const amountPesewas = toPesewas(input.amount);
  if (amountPesewas <= 0) {
    throw new ActionError("Enter a payment amount greater than zero.");
  }

  const paidAt = parsePaymentDate(input.paidAt);

  try {
    return await prisma.$transaction(
      async (tx) => {
        const customer = await tx.customer.findUnique({
          where: { id: input.customerId },
          select: { name: true, balance: true },
        });

        if (!customer) throw new ActionError("That customer no longer exists.");

        const balancePesewas = toPesewas(customer.balance);
        if (balancePesewas <= 0) {
          throw new ActionError(`${customer.name} has no outstanding balance.`);
        }
        if (amountPesewas > balancePesewas) {
          throw new ActionError(
            `The payment exceeds the outstanding balance of GH₵${money(balancePesewas)}.`,
          );
        }

        const reference = await nextDocumentNumber(tx, "payment", "PAY");

        await tx.payment.create({
          data: {
            reference,
            customerId: input.customerId,
            direction: "IN",
            method: input.method as PaymentMethod,
            amount: money(amountPesewas),
            status: "CONFIRMED",
            providerReference: input.reference || null,
            notes: input.notes ?? null,
            paidAt,
            recordedById: actor.id,
          },
        });

        // Allocate the payment against the oldest open sales so the sale
        // balances agree with the account ledger.
        const openSales = await tx.sale.findMany({
          where: {
            customerId: input.customerId,
            balanceDue: { gt: 0 },
            status: { in: ["COMPLETED", "PARTIALLY_PAID", "CREDIT"] },
          },
          orderBy: { soldAt: "asc" },
          select: { id: true, number: true, balanceDue: true, amountPaid: true },
        });

        let unallocated = amountPesewas;
        const allocations: { number: string; amount: string }[] = [];
        const saleIds: string[] = [];

        for (const sale of openSales) {
          if (unallocated <= 0) break;

          const duePesewas = toPesewas(sale.balanceDue);
          const applied = Math.min(unallocated, duePesewas);
          if (applied <= 0) continue;

          const nextDue = duePesewas - applied;
          await tx.sale.update({
            where: { id: sale.id },
            data: {
              balanceDue: money(nextDue),
              amountPaid: money(toPesewas(sale.amountPaid) + applied),
              status: nextDue === 0 ? ("COMPLETED" as const) : ("PARTIALLY_PAID" as const),
            },
          });

          allocations.push({ number: sale.number, amount: money(applied) });
          saleIds.push(sale.id);
          unallocated -= applied;
        }

        const updated = await tx.customer.update({
          where: { id: input.customerId },
          data: { balance: { decrement: money(amountPesewas) } },
          select: { balance: true },
        });

        await writeAudit(tx, {
          actorId: actor.id,
          actorName: actor.name,
          action: "customer.payment_received",
          entityType: "Customer",
          entityId: input.customerId,
          summary: `Received GH₵${money(amountPesewas)} from ${customer.name} (${reference}).`,
          changes: {
            reference,
            method: input.method,
            amount: money(amountPesewas),
            balanceBefore: money(balancePesewas),
            balanceAfter: money(toPesewas(updated.balance)),
            allocations,
          },
        });

        return { reference, balance: updated.balance.toString(), saleIds };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15_000 },
    );
  } catch (error) {
    if (isSerializationFailure(error)) {
      throw new ActionError(
        "The account changed while the payment was being recorded. Try again.",
      );
    }
    throw error;
  }
}
