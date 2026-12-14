import { z } from "zod";

/**
 * Shared prescription and patient schemas. Imported by both the server
 * services and the client forms so error names and types stay aligned.
 */

const optionalText = (max = 300) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const optionalId = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.");

const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? undefined : Number(value)),
    z
      .number()
      .int("Enter a whole number.")
      .min(min, `Enter at least ${min}.`)
      .max(max, `Keep it under ${max + 1}.`)
      .optional(),
  );

export const GENDERS = ["MALE", "FEMALE", "OTHER", "UNKNOWN"] as const;

export const GENDER_LABELS: Record<(typeof GENDERS)[number], string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
  UNKNOWN: "Not recorded",
};

export const patientSchema = z.object({
  firstName: z.string().trim().min(1, "Enter the patient's first name.").max(80),
  lastName: z.string().trim().min(1, "Enter the patient's last name.").max(80),
  dateOfBirth: z
    .string()
    .trim()
    .optional()
    .refine(
      (value) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value),
      "Choose a valid date of birth.",
    )
    .refine((value) => {
      if (!value) return true;
      const parsed = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed <= new Date();
    }, "Date of birth cannot be in the future."),
  gender: z.enum(GENDERS),
  phone: optionalText(40),
  nhisNumber: optionalText(40),
  customerId: optionalId,
  notes: optionalText(500),
});

export type PatientInput = z.infer<typeof patientSchema>;

export const ALLERGY_SEVERITIES = ["MILD", "MODERATE", "SEVERE"] as const;

export const ALLERGY_SEVERITY_LABELS: Record<(typeof ALLERGY_SEVERITIES)[number], string> = {
  MILD: "Mild",
  MODERATE: "Moderate",
  SEVERE: "Severe",
};

export const patientAllergySchema = z.object({
  patientId: z.string().min(1),
  allergen: z.string().trim().min(2, "Enter the allergen.").max(80),
  reaction: optionalText(160),
  severity: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : undefined))
    .refine(
      (value) => !value || (ALLERGY_SEVERITIES as readonly string[]).includes(value),
      "Choose a valid severity.",
    ),
});

export type PatientAllergyInput = z.infer<typeof patientAllergySchema>;

export const prescriptionItemSchema = z.object({
  productId: z.string().min(1, "Choose a medicine."),
  dosageInstructions: z
    .string()
    .trim()
    .min(3, "Describe how the medicine should be taken.")
    .max(200),
  quantityPrescribed: z.coerce
    .number()
    .positive("Quantity must be greater than zero.")
    .max(100_000, "That quantity is too large."),
  durationDays: optionalInt(1, 365),
  refillsAllowed: z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? 0 : Number(value)),
    z.number().int("Enter a whole number.").min(0, "Cannot be negative.").max(12, "Maximum 12 refills."),
  ),
});

export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>;

export const prescriptionSchema = z.object({
  patientId: z.string().min(1, "Choose a patient."),
  prescriberName: z.string().trim().min(2, "Enter the prescriber's name.").max(120),
  prescriberQualification: optionalText(120),
  prescriberRegistration: optionalText(60),
  prescriberContact: optionalText(80),
  issuedAt: isoDate,
  notes: optionalText(500),
  items: z
    .array(prescriptionItemSchema)
    .min(1, "Add at least one medicine.")
    .max(20, "Use a maximum of 20 medicines per prescription."),
});

export type PrescriptionInput = z.infer<typeof prescriptionSchema>;

export const prescriptionDecisionSchema = z.object({
  prescriptionId: z.string().min(1),
  reason: z
    .string()
    .trim()
    .min(3, "Give a short reason.")
    .max(300, "Keep the reason under 300 characters."),
});

export type PrescriptionDecisionInput = z.infer<typeof prescriptionDecisionSchema>;

export const PRESCRIPTION_STATUS_LABELS: Record<string, string> = {
  RECEIVED: "Received",
  VERIFIED: "Verified",
  PARTIALLY_DISPENSED: "Partially dispensed",
  DISPENSED: "Dispensed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};
