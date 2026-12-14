import { z } from "zod";

/**
 * Shared procurement schemas. They are imported by both the server services
 * and the client forms so error names and types stay aligned.
 */

const optionalText = z
  .string()
  .trim()
  .max(300)
  .optional()
  .transform((value) => (value ? value : undefined));

const optionalId = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const optionalIsoDate = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.");

export const SUPPLIER_TYPES = [
  "MANUFACTURER",
  "DISTRIBUTOR",
  "WHOLESALER",
  "RETAILER",
  "OTHER",
] as const;

export const supplierSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Enter a supplier code.")
    .max(24)
    .regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers and dashes only.")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2, "Enter the supplier name.").max(160),
  contactName: optionalText,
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
  city: optionalText,
  region: optionalText,
  supplierType: z.enum(SUPPLIER_TYPES),
  paymentTermsDays: z.coerce
    .number()
    .int("Payment terms must be a whole number of days.")
    .min(0, "Cannot be negative.")
    .max(365, "Keep payment terms under a year."),
  tin: optionalText,
  status: z.enum(["ACTIVE", "INACTIVE", "BLACKLISTED"]),
  notes: optionalText,
});

export type SupplierInput = z.infer<typeof supplierSchema>;

export const purchaseOrderItemSchema = z.object({
  productId: z.string().min(1, "Choose a product."),
  quantity: z.coerce
    .number()
    .positive("Quantity must be greater than zero.")
    .max(1_000_000),
  unitCost: z.coerce.number().min(0, "Cost cannot be negative.").max(10_000_000),
});

export const purchaseOrderSchema = z.object({
  supplierId: z.string().min(1, "Choose a supplier."),
  orderDate: isoDate,
  expectedDate: optionalIsoDate,
  notes: optionalText,
  items: z.array(purchaseOrderItemSchema).min(1, "Add at least one order line."),
});

export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;
export type PurchaseOrderItemInput = z.infer<typeof purchaseOrderItemSchema>;

export const RECEIPT_LINE_DEFAULTS = {
  quantity: "0",
  rejectedQuantity: "0",
  batchNumber: "",
  manufacturingDate: "",
  expiryDate: "",
} as const;

export const goodsReceiptLineSchema = z.object({
  purchaseOrderItemId: z.string().min(1),
  quantity: z.coerce.number().min(0, "Quantity cannot be negative."),
  rejectedQuantity: z.coerce.number().min(0, "Rejected quantity cannot be negative."),
  batchNumber: z.string().trim().max(60).optional(),
  manufacturingDate: z.string().trim().optional(),
  expiryDate: z.string().trim().optional(),
  unitCost: z.coerce.number().min(0, "Cost cannot be negative."),
  sellingPrice: z.coerce.number().min(0, "Price cannot be negative."),
});

export const goodsReceiptSchema = z.object({
  purchaseOrderId: z.string().min(1),
  locationId: z.string().min(1, "Choose a stock location."),
  invoiceNumber: optionalText,
  invoiceDate: optionalIsoDate,
  notes: optionalText,
  lines: z.array(goodsReceiptLineSchema).min(1),
});

export type GoodsReceiptInput = z.infer<typeof goodsReceiptSchema>;
export type GoodsReceiptLineInput = z.infer<typeof goodsReceiptLineSchema>;

export const supplierPaymentSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive("Enter an amount greater than zero.").max(10_000_000),
  method: z.enum([
    "CASH",
    "MTN_MOMO",
    "TELECEL_CASH",
    "AIRTELTIGO_MONEY",
    "BANK_TRANSFER",
    "CARD",
    "CHEQUE",
    "OTHER",
  ]),
  paidAt: z.string().trim().optional(),
  notes: optionalText,
});

export type SupplierPaymentInput = z.infer<typeof supplierPaymentSchema>;

export const SUPPLIER_TYPE_LABELS: Record<(typeof SUPPLIER_TYPES)[number], string> = {
  MANUFACTURER: "Manufacturer",
  DISTRIBUTOR: "Distributor",
  WHOLESALER: "Wholesaler",
  RETAILER: "Retailer",
  OTHER: "Other",
};

export const PURCHASE_ORDER_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Awaiting approval",
  APPROVED: "Approved",
  PARTIALLY_RECEIVED: "Partially received",
  RECEIVED: "Received",
  CANCELLED: "Cancelled",
  REJECTED: "Rejected",
};

export const SUPPLIER_PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  MTN_MOMO: "MTN MoMo",
  TELECEL_CASH: "Telecel Cash",
  AIRTELTIGO_MONEY: "AirtelTigo Money",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  CHEQUE: "Cheque",
  OTHER: "Other",
};
