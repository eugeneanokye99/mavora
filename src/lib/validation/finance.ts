import { z } from "zod";

import { SALE_PAYMENT_METHODS } from "@/lib/validation/sale";

/**
 * Expenses and cash sessions. Payment methods mirror the till so the cash
 * drawer reconciliation can match counter takings exactly; customer credit is
 * not a way to pay an expense.
 */

const optionalText = z
  .string()
  .trim()
  .max(400)
  .optional()
  .transform((value) => (value ? value : undefined));

export const EXPENSE_METHODS = SALE_PAYMENT_METHODS;

export type ExpenseMethod = (typeof EXPENSE_METHODS)[number];

export const expenseSchema = z.object({
  categoryId: z.string().min(1, "Choose an expense category."),
  amount: z.coerce
    .number()
    .positive("Enter an amount greater than zero.")
    .max(10_000_000, "That amount is too large."),
  paidAt: z.string().trim().optional(),
  method: z.enum(EXPENSE_METHODS),
  payee: optionalText,
  description: z
    .string()
    .trim()
    .min(3, "Describe the expense.")
    .max(300, "Keep the description under 300 characters."),
});

export type ExpenseInput = z.infer<typeof expenseSchema>;

export const cashOpenSchema = z.object({
  registerId: z.string().min(1, "Choose a cash register."),
  openingFloat: z.coerce
    .number()
    .min(0, "The opening float cannot be negative.")
    .max(1_000_000, "That float is too large."),
  notes: optionalText,
});

export type CashOpenInput = z.infer<typeof cashOpenSchema>;

export const cashCloseSchema = z.object({
  sessionId: z.string().min(1, "Missing cash session."),
  countedCash: z.coerce
    .number()
    .min(0, "Counted cash cannot be negative.")
    .max(10_000_000, "That amount is too large."),
  notes: optionalText,
});

export type CashCloseInput = z.infer<typeof cashCloseSchema>;
