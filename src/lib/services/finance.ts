import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma, type PaymentMethod } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth-session";
import { nextDocumentNumber } from "@/lib/document-number";
import type { CashCloseInput, CashOpenInput, ExpenseInput } from "@/lib/validation/finance";

/**
 * Finance operations that are not tied to a single sale: expenses and the
 * cash drawer. Every write is an append-only record inside one transaction
 * with its audit entry.
 */

const PESEWAS = 100;

function toPesewas(value: unknown): number {
  return Math.round(Number(value) * PESEWAS);
}

function money(pesewas: number): string {
  return (pesewas / PESEWAS).toFixed(2);
}

function todayUtc(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function parsePaidAt(value: string | undefined): Date {
  if (!value) return new Date();

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new ActionError("Choose a valid expense date.");
  }
  if (parsed > todayUtc()) {
    throw new ActionError("Expenses cannot be dated in the future.");
  }

  // Today's expense should land after today's till takings, so use the current
  // time rather than midnight.
  return parsed.getTime() === todayUtc().getTime() ? new Date() : parsed;
}

export type ExpenseResult = { id: string; reference: string; category: string };

export async function recordExpense(
  input: ExpenseInput,
  actor: CurrentUser,
): Promise<ExpenseResult> {
  const category = await prisma.expenseCategory.findUnique({
    where: { id: input.categoryId },
    select: { id: true, name: true },
  });

  if (!category) throw new ActionError("That expense category no longer exists.");

  const amountPesewas = toPesewas(input.amount);
  if (amountPesewas <= 0) throw new ActionError("Enter an amount greater than zero.");

  const paidAt = parsePaidAt(input.paidAt);

  return prisma.$transaction(async (tx) => {
    const reference = await nextDocumentNumber(tx, "expense", "EXP");

    const expense = await tx.expense.create({
      data: {
        reference,
        categoryId: category.id,
        amount: money(amountPesewas),
        paidAt,
        method: input.method as PaymentMethod,
        payee: input.payee ?? null,
        description: input.description,
        recordedById: actor.id,
      },
      select: { id: true, reference: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "expense.recorded",
      entityType: "Expense",
      entityId: expense.id,
      summary: `Recorded ${money(amountPesewas)} for ${category.name}.`,
      changes: {
        reference,
        category: category.name,
        method: input.method,
        payee: input.payee ?? null,
      },
    });

    return { id: expense.id, reference: expense.reference, category: category.name };
  });
}

export type CashSessionResult = { id: string; register: string };

export async function openCashSession(
  input: CashOpenInput,
  actor: CurrentUser,
): Promise<CashSessionResult> {
  return prisma.$transaction(
    async (tx) => {
      const register = await tx.cashRegister.findUnique({
        where: { id: input.registerId },
        select: { id: true, name: true, isActive: true },
      });

      if (!register) throw new ActionError("That cash register no longer exists.");
      if (!register.isActive) {
        throw new ActionError(`${register.name} is inactive. Choose another register.`);
      }

      const existing = await tx.cashSession.findFirst({
        where: { registerId: register.id, status: "OPEN" },
        select: { id: true, openedAt: true },
      });

      if (existing) {
        throw new ActionError(
          `${register.name} already has an open session. Close it before opening another.`,
        );
      }

      const session = await tx.cashSession.create({
        data: {
          registerId: register.id,
          status: "OPEN",
          openedById: actor.id,
          openingFloat: money(toPesewas(input.openingFloat)),
          notes: input.notes ?? null,
        },
        select: { id: true },
      });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "cash_session.opened",
        entityType: "CashSession",
        entityId: session.id,
        summary: `Opened ${register.name} with a float of ${money(toPesewas(input.openingFloat))}.`,
        changes: { register: register.name, openingFloat: input.openingFloat },
      });

      return { id: session.id, register: register.name };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15_000 },
  );
}

export type CashCloseResult = {
  id: string;
  register: string;
  expectedCash: string;
  countedCash: string;
  variance: string;
};

export async function closeCashSession(
  input: CashCloseInput,
  actor: CurrentUser,
): Promise<CashCloseResult> {
  return prisma.$transaction(
    async (tx) => {
      const session = await tx.cashSession.findUnique({
        where: { id: input.sessionId },
        select: {
          id: true,
          status: true,
          openedAt: true,
          openingFloat: true,
          notes: true,
          register: { select: { name: true } },
        },
      });

      if (!session) throw new ActionError("That cash session no longer exists.");
      if (session.status !== "OPEN") {
        throw new ActionError("This cash session is already closed.");
      }

      const [cashIn, cashOut, cashExpenses] = await Promise.all([
        tx.payment.aggregate({
          where: {
            direction: "IN",
            status: "CONFIRMED",
            method: "CASH",
            paidAt: { gte: session.openedAt },
          },
          _sum: { amount: true },
        }),
        tx.payment.aggregate({
          where: {
            direction: "OUT",
            status: "CONFIRMED",
            method: "CASH",
            paidAt: { gte: session.openedAt },
          },
          _sum: { amount: true },
        }),
        tx.expense.aggregate({
          where: { method: "CASH", paidAt: { gte: session.openedAt } },
          _sum: { amount: true },
        }),
      ]);

      const expectedPesewas =
        toPesewas(session.openingFloat) +
        toPesewas(cashIn._sum.amount) -
        toPesewas(cashOut._sum.amount) -
        toPesewas(cashExpenses._sum.amount);
      const countedPesewas = toPesewas(input.countedCash);
      const variancePesewas = countedPesewas - expectedPesewas;

      await tx.cashSession.update({
        where: { id: session.id },
        data: {
          status: "CLOSED",
          closedById: actor.id,
          closedAt: new Date(),
          countedCash: money(countedPesewas),
          expectedCash: money(expectedPesewas),
          variance: money(variancePesewas),
          notes: input.notes ?? session.notes,
        },
      });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "cash_session.closed",
        entityType: "CashSession",
        entityId: session.id,
        summary: `Closed ${session.register.name}. Expected ${money(expectedPesewas)}, counted ${money(countedPesewas)}.`,
        changes: {
          register: session.register.name,
          expectedCash: money(expectedPesewas),
          countedCash: money(countedPesewas),
          variance: money(variancePesewas),
        },
      });

      return {
        id: session.id,
        register: session.register.name,
        expectedCash: money(expectedPesewas),
        countedCash: money(countedPesewas),
        variance: money(variancePesewas),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 },
  );
}

export type CashBreakdown = {
  openingFloatPesewas: number;
  cashInPesewas: number;
  cashOutPesewas: number;
  cashExpensesPesewas: number;
  expectedPesewas: number;
};

/**
 * Shared by the cash pages and the close form preview so the expected drawer
 * figure is calculated in exactly one place.
 */
export async function cashBreakdown(openedAt: Date, openingFloat: unknown): Promise<CashBreakdown> {
  const [cashIn, cashOut, cashExpenses] = await Promise.all([
    prisma.payment.aggregate({
      where: { direction: "IN", status: "CONFIRMED", method: "CASH", paidAt: { gte: openedAt } },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { direction: "OUT", status: "CONFIRMED", method: "CASH", paidAt: { gte: openedAt } },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: { method: "CASH", paidAt: { gte: openedAt } },
      _sum: { amount: true },
    }),
  ]);

  const openingFloatPesewas = toPesewas(openingFloat);
  const cashInPesewas = toPesewas(cashIn._sum.amount);
  const cashOutPesewas = toPesewas(cashOut._sum.amount);
  const cashExpensesPesewas = toPesewas(cashExpenses._sum.amount);

  return {
    openingFloatPesewas,
    cashInPesewas,
    cashOutPesewas,
    cashExpensesPesewas,
    expectedPesewas:
      openingFloatPesewas + cashInPesewas - cashOutPesewas - cashExpensesPesewas,
  };
}
