import { z } from "zod";

/**
 * Payment methods a cashier can take at the counter. CUSTOMER_CREDIT is not a
 * tender: credit is recorded by leaving part of the sale unpaid, so it is
 * deliberately excluded from the payment list.
 */
export const SALE_PAYMENT_METHODS = [
  "CASH",
  "MTN_MOMO",
  "TELECEL_CASH",
  "AT_MONEY",
  "CARD",
  "BANK_TRANSFER",
] as const;

export type SalePaymentMethod = (typeof SALE_PAYMENT_METHODS)[number];

export const SALE_PAYMENT_METHOD_LABELS: Record<SalePaymentMethod, string> = {
  CASH: "Cash",
  MTN_MOMO: "MTN MoMo",
  TELECEL_CASH: "Telecel Cash",
  AT_MONEY: "AT Money",
  CARD: "Card",
  BANK_TRANSFER: "Bank transfer",
};

export const saleItemInputSchema = z.object({
  productId: z.string().min(1, "Choose a product."),
  quantity: z.coerce
    .number()
    .positive("Quantity must be greater than zero.")
    .max(100_000, "That quantity is too large."),
  discount: z.coerce.number().min(0, "Discount cannot be negative.").default(0),
});

export const salePaymentInputSchema = z.object({
  method: z.enum(SALE_PAYMENT_METHODS),
  amount: z.coerce.number().min(0, "Payment cannot be negative."),
  reference: z.string().trim().max(80).optional(),
});

export const saleCheckoutSchema = z.object({
  customerId: z.string().trim().optional(),
  patientId: z.string().trim().optional(),
  prescriptionId: z.string().trim().optional(),
  notes: z.string().trim().max(300).optional(),
  items: z.array(saleItemInputSchema).min(1, "Add at least one item to the sale."),
  payments: z.array(salePaymentInputSchema).max(8, "Use a maximum of eight payment lines.").default([]),
});

export type SaleCheckoutInput = z.infer<typeof saleCheckoutSchema>;
