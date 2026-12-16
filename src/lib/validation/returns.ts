import { z } from "zod";

import { SALE_PAYMENT_METHODS } from "@/lib/validation/sale";

/**
 * Customer returns/refunds and supplier returns. Shared by the services and
 * the client forms so the labels and accepted values cannot drift apart.
 */

const optionalText = z
  .string()
  .trim()
  .max(400)
  .optional()
  .transform((value) => (value ? value : undefined));

export const SALES_RETURN_REASONS = [
  "WRONG_ITEM",
  "CUSTOMER_CHANGED_MIND",
  "DAMAGED",
  "EXPIRED",
  "ADVERSE_REACTION",
  "RECALL",
  "OTHER",
] as const;

export type SalesReturnReason = (typeof SALES_RETURN_REASONS)[number];

export const SALES_RETURN_REASON_LABELS: Record<SalesReturnReason, string> = {
  WRONG_ITEM: "Wrong item dispensed",
  CUSTOMER_CHANGED_MIND: "Customer changed their mind",
  DAMAGED: "Damaged after sale",
  EXPIRED: "Expired or near expiry",
  ADVERSE_REACTION: "Adverse reaction",
  RECALL: "Manufacturer recall",
  OTHER: "Other",
};

export const RETURN_DISPOSITIONS = ["RESTOCK", "QUARANTINE", "DISPOSE"] as const;

export type ReturnDisposition = (typeof RETURN_DISPOSITIONS)[number];

export const RETURN_DISPOSITION_LABELS: Record<ReturnDisposition, string> = {
  RESTOCK: "Return to sellable stock",
  QUARANTINE: "Hold in quarantine",
  DISPOSE: "Dispose (do not restock)",
};

export const RETURN_DISPOSITION_HINTS: Record<ReturnDisposition, string> = {
  RESTOCK: "Only for unopened, undamaged goods. Expired or quarantined batches stay out of the sellable pool.",
  QUARANTINE: "Keeps the quantity on record but out of FEFO selling until a pharmacist releases it.",
  DISPOSE: "The quantity is written off immediately and is not added back to stock.",
};

export const salesReturnItemSchema = z.object({
  saleItemId: z.string().min(1, "Choose a sale line."),
  quantity: z.coerce
    .number()
    .positive("Enter a quantity greater than zero.")
    .max(100_000, "That quantity is too large."),
  disposition: z.enum(RETURN_DISPOSITIONS),
  condition: optionalText,
});

export type SalesReturnItemInput = z.infer<typeof salesReturnItemSchema>;

export const salesReturnSchema = z.object({
  saleId: z.string().min(1, "Choose the sale being returned."),
  reason: z.enum(SALES_RETURN_REASONS),
  refundMethod: z
    .preprocess((value) => (value === "" ? undefined : value), z.enum(SALE_PAYMENT_METHODS).optional()),
  notes: optionalText,
  items: z.array(salesReturnItemSchema).min(1, "Select at least one item to return."),
});

export type SalesReturnInput = z.infer<typeof salesReturnSchema>;

export const supplierReturnItemSchema = z.object({
  batchId: z.string().min(1, "Choose a batch."),
  quantity: z.coerce
    .number()
    .positive("Enter a quantity greater than zero.")
    .max(100_000, "That quantity is too large."),
});

export type SupplierReturnItemInput = z.infer<typeof supplierReturnItemSchema>;

export const supplierReturnSchema = z.object({
  supplierId: z.string().min(1, "Choose the supplier."),
  reason: z
    .string()
    .trim()
    .min(3, "Describe why the goods are going back.")
    .max(300, "Keep the reason under 300 characters."),
  items: z.array(supplierReturnItemSchema).min(1, "Add at least one batch to the return."),
});

export type SupplierReturnInput = z.infer<typeof supplierReturnSchema>;
