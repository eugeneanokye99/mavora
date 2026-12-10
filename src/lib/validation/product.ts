import { z } from "zod";

const optionalText = z
  .string()
  .trim()
  .max(240)
  .optional()
  .transform((value) => (value ? value : undefined));

const optionalId = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .enum(values)
    .optional()
    .or(z.literal("").transform(() => undefined));

export const productFormSchema = z.object({
  name: z.string().trim().min(2, "Enter the product name.").max(160),
  sku: z
    .string()
    .trim()
    .min(2, "Enter a SKU.")
    .max(40)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Use letters, numbers, dots, dashes or underscores."),
  genericName: optionalText,
  brandName: optionalText,
  description: optionalText,
  categoryId: optionalId,
  manufacturerId: optionalId,
  productType: z.enum(["MEDICINE", "NON_MEDICINE"]),
  prescriptionClass: z.enum(["OTC", "PHARMACY_ONLY", "PRESCRIPTION_ONLY", "CONTROLLED"]),
  strength: optionalText,
  dosageForm: optionalEnum([
    "TABLET",
    "CAPSULE",
    "SYRUP",
    "SUSPENSION",
    "INJECTION",
    "CREAM",
    "OINTMENT",
    "DROPS",
    "SUPPOSITORY",
    "INHALER",
    "POWDER",
    "DEVICE",
    "OTHER",
  ]),
  route: optionalEnum([
    "ORAL",
    "TOPICAL",
    "INTRAVENOUS",
    "INTRAMUSCULAR",
    "SUBCUTANEOUS",
    "RECTAL",
    "INHALATION",
    "OPHTHALMIC",
    "OTIC",
    "NASAL",
    "VAGINAL",
    "OTHER",
  ]),
  unit: z.string().trim().min(1, "Enter the selling unit.").max(40),
  packSize: optionalText,
  storageCondition: z.enum(["AMBIENT", "COOL_DRY", "REFRIGERATED", "CONTROLLED"]),
  reorderLevel: z.coerce.number().min(0, "Cannot be negative.").max(1_000_000),
  sellingPrice: z.coerce.number().min(0, "Cannot be negative.").max(10_000_000),
  purchasePrice: z.coerce.number().min(0, "Cannot be negative.").max(10_000_000),
  registrationNumber: optionalText,
  registrationStatus: z.enum(["REGISTERED", "PENDING", "EXPIRED", "UNREGISTERED"]),
  registrationExpiry: z
    .string()
    .optional()
    .transform((value) => (value ? new Date(`${value}T00:00:00.000Z`) : undefined)),
  barcode: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || /^\d{8,14}$/.test(value), "Barcodes must be 8–14 digits."),
  status: z.enum(["ACTIVE", "INACTIVE", "DISCONTINUED"]),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;
