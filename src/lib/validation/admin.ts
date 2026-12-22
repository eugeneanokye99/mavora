import { z } from "zod";

export const staffSchema = z.object({
  name: z.string().trim().min(2, "Enter the staff member's name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  phone: z.string().trim().max(40).optional().transform((v) => (v ? v : undefined)),
  staffNumber: z.string().trim().max(40).optional().transform((v) => (v ? v : undefined)),
  jobTitle: z.string().trim().max(80).optional().transform((v) => (v ? v : undefined)),
  roleIds: z.array(z.string().min(1)).min(1, "Select at least one role."),
  password: z.string().min(10, "Password must be at least 10 characters.").max(200),
  isActive: z.boolean().optional().default(true),
});

export type StaffInput = z.infer<typeof staffSchema>;

export const staffUpdateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2, "Enter the staff member's name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  phone: z.string().trim().max(40).optional().transform((v) => (v ? v : undefined)),
  staffNumber: z.string().trim().max(40).optional().transform((v) => (v ? v : undefined)),
  jobTitle: z.string().trim().max(80).optional().transform((v) => (v ? v : undefined)),
  roleIds: z.array(z.string().min(1)).min(1, "Select at least one role."),
  isActive: z.boolean().optional().default(true),
});

export type StaffUpdateInput = z.infer<typeof staffUpdateSchema>;

export const passwordResetSchema = z.object({
  userId: z.string().min(1),
  password: z.string().min(10, "Password must be at least 10 characters.").max(200),
});

export type PasswordResetInput = z.infer<typeof passwordResetSchema>;

export const roleSchema = z.object({
  name: z.string().trim().min(2, "Enter a role name.").max(80),
  description: z.string().trim().max(300).optional().transform((v) => (v ? v : undefined)),
  permissionKeys: z.array(z.string().min(1)).default([]),
});

export type RoleInput = z.infer<typeof roleSchema>;

export const roleUpdateSchema = roleSchema.extend({ id: z.string().min(1) });
export type RoleUpdateInput = z.infer<typeof roleUpdateSchema>;

export const settingsSchema = z.object({
  pharmacyName: z.string().trim().min(2, "Enter the pharmacy name.").max(160),
  licenseNumber: z.string().trim().max(120).optional().transform((v) => (v ? v : undefined)),
  phone: z.string().trim().max(40).optional().transform((v) => (v ? v : undefined)),
  email: z.string().trim().email("Enter a valid email address.").max(200).optional().or(z.literal("")).transform((v) => (v ? v : undefined)),
  address: z.string().trim().max(400).optional().transform((v) => (v ? v : undefined)),
  city: z.string().trim().max(120).optional().transform((v) => (v ? v : undefined)),
  region: z.string().trim().max(120).optional().transform((v) => (v ? v : undefined)),
  digitalAddress: z.string().trim().max(40).optional().transform((v) => (v ? v : undefined)),
  receiptFooter: z.string().trim().max(300).optional().transform((v) => (v ? v : undefined)),
  taxRatePercent: z.coerce.number().min(0).max(100).default(0),
  currency: z.string().trim().min(2).max(10).default("GHS"),
  timezone: z.string().trim().min(2).max(80).default("Africa/Accra"),
  lowStockThresholdDays: z.coerce.number().int().min(0).max(3650).default(0),
  expiryWarningDays: z.coerce.number().int().min(1).max(3650).default(90),
});

export type SettingsInput = z.infer<typeof settingsSchema>;

export const SETTINGS_DEFAULTS: SettingsInput = {
  pharmacyName: "Mavora Pharmacy",
  licenseNumber: undefined,
  phone: undefined,
  email: undefined,
  address: undefined,
  city: undefined,
  region: undefined,
  digitalAddress: undefined,
  receiptFooter: "Thank you for your purchase.",
  taxRatePercent: 0,
  currency: "GHS",
  timezone: "Africa/Accra",
  lowStockThresholdDays: 0,
  expiryWarningDays: 90,
};
