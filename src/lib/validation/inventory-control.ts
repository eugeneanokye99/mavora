import { z } from "zod";

/**
 * Inventory control schemas and labels. Shared by the server services, the
 * server actions and the client forms.
 */

export const ADJUSTMENT_REASON_OPTIONS = [
  { value: "DAMAGE", label: "Damaged stock", movement: "DAMAGE" },
  { value: "EXPIRY_WRITE_OFF", label: "Expired stock write-off", movement: "EXPIRY_WRITE_OFF" },
  { value: "LOSS", label: "Theft or unexplained loss", movement: "ADJUSTMENT" },
  { value: "CORRECTION", label: "Record correction", movement: "ADJUSTMENT" },
  { value: "FOUND", label: "Found stock", movement: "ADJUSTMENT" },
  { value: "OTHER", label: "Other", movement: "ADJUSTMENT" },
] as const;

export type AdjustmentReason = (typeof ADJUSTMENT_REASON_OPTIONS)[number]["value"];

export const ADJUSTMENT_REASON_LABELS: Record<AdjustmentReason, string> = {
  DAMAGE: "Damaged stock",
  EXPIRY_WRITE_OFF: "Expired stock write-off",
  LOSS: "Theft or unexplained loss",
  CORRECTION: "Record correction",
  FOUND: "Found stock",
  OTHER: "Other",
};

export const ADJUSTMENT_REASONS = ADJUSTMENT_REASON_OPTIONS.map((option) => option.value);

export const stockAdjustmentSchema = z.object({
  reason: z.enum(["DAMAGE", "EXPIRY_WRITE_OFF", "LOSS", "CORRECTION", "FOUND", "OTHER"]),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        batchId: z.string().min(1, "Choose a batch."),
        adjustedQty: z.coerce
          .number()
          .min(0, "The counted quantity cannot be negative.")
          .max(1_000_000, "That quantity is too large."),
      }),
    )
    .min(1, "Add at least one batch to adjust."),
});

export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;

export const stockCountStartSchema = z.object({
  locationId: z.string().min(1, "Choose a stock location."),
  notes: z.string().trim().max(300).optional(),
});

export type StockCountStartInput = z.infer<typeof stockCountStartSchema>;

export const stockCountSaveSchema = z.object({
  countId: z.string().min(1),
  intent: z.enum(["save", "submit"]).default("save"),
  items: z.array(
    z.object({
      itemId: z.string().min(1),
      countedQty: z
        .union([z.number(), z.string(), z.null()])
        .transform((value) => {
          if (value === null || value === "") return null;
          const parsed = Number(value);
          return Number.isFinite(parsed) ? parsed : null;
        })
        .pipe(z.number().min(0, "A count cannot be negative.").max(1_000_000).nullable()),
    }),
  ),
});

export type StockCountSaveInput = z.infer<typeof stockCountSaveSchema>;

export const stockAdjustmentDecisionSchema = z.object({
  id: z.string().min(1, "Missing adjustment identifier."),
  note: z.string().trim().max(300).optional(),
});

export type StockAdjustmentDecisionInput = z.infer<typeof stockAdjustmentDecisionSchema>;
