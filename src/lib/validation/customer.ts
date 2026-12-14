import { z } from "zod";

import { SALE_PAYMENT_METHODS } from "@/lib/validation/sale";

/**
 * Customer account schemas. Shared by the server services and the client
 * forms so error names and types stay aligned.
 */

const optionalText = z
  .string()
  .trim()
  .max(300)
  .optional()
  .transform((value) => (value ? value : undefined));

export const CUSTOMER_CATEGORIES = [
  "WALK_IN",
  "REGULAR",
  "CORPORATE",
  "STAFF",
  "INSURANCE",
] as const;

export type CustomerCategory = (typeof CUSTOMER_CATEGORIES)[number];

export const CUSTOMER_CATEGORY_LABELS: Record<CustomerCategory, string> = {
  WALK_IN: "Walk-in",
  REGULAR: "Regular",
  CORPORATE: "Corporate account",
  STAFF: "Staff account",
  INSURANCE: "Insurance",
};

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Enter the customer name.").max(160),
  phone: optionalText,
  email: z
    .string()
    .trim()
    .optional()
    .refine(
      (value) => !value || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value),
      "Enter a valid email address.",
    ),
  address: optionalText,
  category: z.enum(CUSTOMER_CATEGORIES),
  creditLimit: z.coerce
    .number()
    .min(0, "Credit limit cannot be negative.")
    .max(10_000_000, "That credit limit is too large."),
  nhisNumber: optionalText,
  notes: optionalText,
});

export type CustomerInput = z.infer<typeof customerSchema>;

export const customerPaymentSchema = z.object({
  customerId: z.string().min(1, "Missing customer."),
  amount: z.coerce
    .number()
    .positive("Enter an amount greater than zero.")
    .max(10_000_000, "That amount is too large."),
  method: z.enum(SALE_PAYMENT_METHODS),
  reference: z.string().trim().max(80).optional(),
  paidAt: z.string().trim().optional(),
  notes: optionalText,
});

export type CustomerPaymentInput = z.infer<typeof customerPaymentSchema>;
