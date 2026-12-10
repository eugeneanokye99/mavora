import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";

import {
  PrismaClient,
  type DosageForm,
  type PrescriptionClass,
  type ProductType,
  type RegistrationStatus,
  type RouteOfAdministration,
  type StorageCondition,
} from "../src/generated/prisma/client";
import { PERMISSIONS, ROLE_PRESETS } from "../src/lib/permissions";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Start the database with `npx prisma dev`.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, max: 5 }),
});

const PASSWORD = "Password123!";

function atMidnight(offsetDays: number) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return date;
}

function daysAgo(offsetDays: number, hour = 10) {
  const date = new Date();
  date.setDate(date.getDate() - offsetDays);
  date.setHours(hour, 15, 0, 0);
  return date;
}

const STAFF = [
  { key: "owner", name: "Ama Mensah", email: "owner@mavora.test", role: "owner", jobTitle: "Managing Director", staffNumber: "MV-001" },
  { key: "manager", name: "Kwame Boateng", email: "manager@mavora.test", role: "manager", jobTitle: "Pharmacy Manager", staffNumber: "MV-002" },
  { key: "pharmacist", name: "Efua Asante", email: "pharmacist@mavora.test", role: "pharmacist", jobTitle: "Superintendent Pharmacist", staffNumber: "MV-003", professional: "PHARMACIST" as const },
  { key: "technician", name: "Yaw Darko", email: "technician@mavora.test", role: "technician", jobTitle: "Pharmacy Technician", staffNumber: "MV-004", professional: "PHARMACY_TECHNICIAN" as const },
  { key: "cashier", name: "Akosua Owusu", email: "cashier@mavora.test", role: "cashier", jobTitle: "Sales Assistant", staffNumber: "MV-005" },
  { key: "inventory", name: "Kojo Antwi", email: "inventory@mavora.test", role: "inventory_officer", jobTitle: "Inventory Officer", staffNumber: "MV-006" },
  { key: "procurement", name: "Abena Sarpong", email: "procurement@mavora.test", role: "procurement_officer", jobTitle: "Procurement Officer", staffNumber: "MV-007" },
  { key: "accountant", name: "Kofi Adjei", email: "accountant@mavora.test", role: "accountant", jobTitle: "Accountant", staffNumber: "MV-008" },
  { key: "admin", name: "Nana Yaa Frimpong", email: "admin@mavora.test", role: "administrator", jobTitle: "Systems Administrator", staffNumber: "MV-009" },
] as const;

const SUPPLIERS = [
  { code: "SUP-001", name: "Danadams Pharmaceuticals Ltd", contactName: "Eric Tetteh", phone: "+233 30 222 3344", city: "Accra", region: "Greater Accra", supplierType: "MANUFACTURER" as const, paymentTermsDays: 30, tin: "C0012345678" },
  { code: "SUP-002", name: "Ernest Chemists Ltd", contactName: "Gifty Amankwah", phone: "+233 30 251 7788", city: "Tema", region: "Greater Accra", supplierType: "MANUFACTURER" as const, paymentTermsDays: 21, tin: "C0019876543" },
  { code: "SUP-003", name: "Kinapharma Ltd", contactName: "Samuel Nkrumah", phone: "+233 24 456 7890", city: "Accra", region: "Greater Accra", supplierType: "DISTRIBUTOR" as const, paymentTermsDays: 14 },
  { code: "SUP-004", name: "M&G Pharmaceuticals Ltd", contactName: "Adwoa Boakye", phone: "+233 30 294 5511", city: "Accra", region: "Greater Accra", supplierType: "MANUFACTURER" as const, paymentTermsDays: 30 },
  { code: "SUP-005", name: "Intravenous Infusions (Ghana) Ltd", contactName: "Peter Agyeman", phone: "+233 30 240 6677", city: "Koforidua", region: "Eastern", supplierType: "MANUFACTURER" as const, paymentTermsDays: 45 },
  { code: "SUP-006", name: "PharmaTrust Wholesale Ghana", contactName: "Hajia Fatima Abubakar", phone: "+233 20 778 9900", city: "Kumasi", region: "Ashanti", supplierType: "WHOLESALER" as const, paymentTermsDays: 7 },
];

const CATEGORIES = [
  "Analgesics & Pain Relief",
  "Antibiotics",
  "Antimalarials",
  "Cardiovascular",
  "Diabetes Care",
  "Antihistamines",
  "Gastrointestinal",
  "Vitamins & Supplements",
  "Dermatology",
  "Respiratory",
  "Medical Supplies",
  "Mother & Baby",
  "Personal Care",
];

const MANUFACTURERS = [
  "Danadams Pharmaceuticals",
  "Ernest Chemists",
  "Kinapharma",
  "M&G Pharmaceuticals",
  "Intravenous Infusions Ghana",
  "GSK Ghana",
  "Sanofi",
  "Novartis",
  "AstraZeneca",
  "Unilever Ghana",
];

type ProductSeed = {
  sku: string;
  name: string;
  genericName?: string;
  category: string;
  manufacturer?: string;
  productType?: ProductType;
  prescriptionClass?: PrescriptionClass;
  strength?: string;
  dosageForm?: DosageForm;
  route?: RouteOfAdministration;
  unit: string;
  packSize?: string;
  storage?: StorageCondition;
  sellingPrice: number;
  purchasePrice: number;
  reorderLevel: number;
  registrationNumber?: string;
  registrationStatus?: RegistrationStatus;
  controlled?: boolean;
};

const PRODUCTS: ProductSeed[] = [
  { sku: "PCM-500-TAB", name: "Paracetamol 500mg Tablets", genericName: "Paracetamol", category: "Analgesics & Pain Relief", manufacturer: "Kinapharma", strength: "500mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", sellingPrice: 18, purchasePrice: 11.5, reorderLevel: 100, registrationNumber: "FDA/PCM/2021/441", registrationStatus: "REGISTERED" },
  { sku: "PCM-120-SYR", name: "Paracetamol Syrup 120mg/5ml", genericName: "Paracetamol", category: "Analgesics & Pain Relief", manufacturer: "Ernest Chemists", strength: "120mg/5ml", dosageForm: "SYRUP", route: "ORAL", unit: "bottle", packSize: "60ml", sellingPrice: 14, purchasePrice: 8.5, reorderLevel: 40, registrationNumber: "FDA/PCM/2020/118", registrationStatus: "REGISTERED" },
  { sku: "IBU-400-TAB", name: "Ibuprofen 400mg Tablets", genericName: "Ibuprofen", category: "Analgesics & Pain Relief", manufacturer: "M&G Pharmaceuticals", strength: "400mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", sellingPrice: 22, purchasePrice: 13.75, reorderLevel: 80, registrationNumber: "FDA/IBU/2022/309", registrationStatus: "REGISTERED" },
  { sku: "DIC-50-TAB", name: "Diclofenac Sodium 50mg Tablets", genericName: "Diclofenac sodium", category: "Analgesics & Pain Relief", manufacturer: "Danadams Pharmaceuticals", strength: "50mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", prescriptionClass: "PHARMACY_ONLY", sellingPrice: 26, purchasePrice: 16.5, reorderLevel: 60, registrationNumber: "FDA/DIC/2021/222", registrationStatus: "REGISTERED" },
  { sku: "TRM-50-CAP", name: "Tramadol 50mg Capsules", genericName: "Tramadol hydrochloride", category: "Analgesics & Pain Relief", manufacturer: "M&G Pharmaceuticals", strength: "50mg", dosageForm: "CAPSULE", route: "ORAL", unit: "capsule", packSize: "30 capsules", prescriptionClass: "CONTROLLED", sellingPrice: 45, purchasePrice: 28, reorderLevel: 30, registrationNumber: "FDA/TRM/2020/087", registrationStatus: "REGISTERED", controlled: true },
  { sku: "AMX-500-CAP", name: "Amoxicillin 500mg Capsules", genericName: "Amoxicillin", category: "Antibiotics", manufacturer: "Danadams Pharmaceuticals", strength: "500mg", dosageForm: "CAPSULE", route: "ORAL", unit: "capsule", packSize: "100 capsules", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 62, purchasePrice: 41, reorderLevel: 50, registrationNumber: "FDA/AMX/2021/556", registrationStatus: "REGISTERED" },
  { sku: "AMC-625-TAB", name: "Amoxicillin/Clavulanate 625mg", genericName: "Amoxicillin + clavulanic acid", category: "Antibiotics", manufacturer: "GSK Ghana", strength: "500mg/125mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 148, purchasePrice: 102, reorderLevel: 30, registrationNumber: "FDA/AMC/2022/671", registrationStatus: "REGISTERED" },
  { sku: "AZI-500-TAB", name: "Azithromycin 500mg Tablets", genericName: "Azithromycin", category: "Antibiotics", manufacturer: "Sanofi", strength: "500mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "6 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 96, purchasePrice: 64, reorderLevel: 24, registrationNumber: "FDA/AZI/2021/712", registrationStatus: "REGISTERED" },
  { sku: "CIP-500-TAB", name: "Ciprofloxacin 500mg Tablets", genericName: "Ciprofloxacin", category: "Antibiotics", manufacturer: "Kinapharma", strength: "500mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "20 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 58, purchasePrice: 35, reorderLevel: 30, registrationNumber: "FDA/CIP/2020/334", registrationStatus: "REGISTERED" },
  { sku: "MET-400-TAB", name: "Metronidazole 400mg Tablets", genericName: "Metronidazole", category: "Antibiotics", manufacturer: "Ernest Chemists", strength: "400mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 32, purchasePrice: 19, reorderLevel: 50, registrationNumber: "FDA/MET/2019/210", registrationStatus: "REGISTERED" },
  { sku: "AL-20120-TAB", name: "Artemether/Lumefantrine 20/120mg", genericName: "Artemether + lumefantrine", category: "Antimalarials", manufacturer: "Novartis", strength: "20mg/120mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "24 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 42, purchasePrice: 26, reorderLevel: 48, registrationNumber: "FDA/AL/2021/845", registrationStatus: "REGISTERED" },
  { sku: "ART-60-INJ", name: "Artesunate 60mg Injection", genericName: "Artesunate", category: "Antimalarials", manufacturer: "Sanofi", strength: "60mg", dosageForm: "INJECTION", route: "INTRAVENOUS", unit: "vial", packSize: "1 vial", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 38, purchasePrice: 24, reorderLevel: 20, registrationNumber: "FDA/ART/2020/402", registrationStatus: "REGISTERED", storage: "COOL_DRY" },
  { sku: "DP-4080-TAB", name: "Dihydroartemisinin/Piperaquine 40/320mg", genericName: "Dihydroartemisinin + piperaquine", category: "Antimalarials", manufacturer: "Kinapharma", strength: "40mg/320mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "9 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 30, purchasePrice: 18.5, reorderLevel: 30, registrationNumber: "FDA/DP/2022/915", registrationStatus: "REGISTERED" },
  { sku: "AML-5-TAB", name: "Amlodipine 5mg Tablets", genericName: "Amlodipine besylate", category: "Cardiovascular", manufacturer: "Danadams Pharmaceuticals", strength: "5mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 28, purchasePrice: 16, reorderLevel: 60, registrationNumber: "FDA/AML/2021/118", registrationStatus: "REGISTERED" },
  { sku: "LIS-10-TAB", name: "Lisinopril 10mg Tablets", genericName: "Lisinopril", category: "Cardiovascular", manufacturer: "AstraZeneca", strength: "10mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 46, purchasePrice: 29, reorderLevel: 40, registrationNumber: "FDA/LIS/2021/303", registrationStatus: "REGISTERED" },
  { sku: "LOS-50-TAB", name: "Losartan 50mg Tablets", genericName: "Losartan potassium", category: "Cardiovascular", manufacturer: "Novartis", strength: "50mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 52, purchasePrice: 33, reorderLevel: 40, registrationNumber: "FDA/LOS/2020/256", registrationStatus: "REGISTERED" },
  { sku: "ATOR-20-TAB", name: "Atorvastatin 20mg Tablets", genericName: "Atorvastatin calcium", category: "Cardiovascular", manufacturer: "AstraZeneca", strength: "20mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 75, purchasePrice: 48, reorderLevel: 30, registrationNumber: "FDA/ATOR/2022/517", registrationStatus: "REGISTERED" },
  { sku: "MTF-500-TAB", name: "Metformin 500mg Tablets", genericName: "Metformin hydrochloride", category: "Diabetes Care", manufacturer: "M&G Pharmaceuticals", strength: "500mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "60 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 34, purchasePrice: 20, reorderLevel: 60, registrationNumber: "FDA/MTF/2021/619", registrationStatus: "REGISTERED" },
  { sku: "GLB-5-TAB", name: "Glibenclamide 5mg Tablets", genericName: "Glibenclamide", category: "Diabetes Care", manufacturer: "Ernest Chemists", strength: "5mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 24, purchasePrice: 13, reorderLevel: 40, registrationNumber: "FDA/GLB/2019/144", registrationStatus: "REGISTERED" },
  { sku: "INS-100-INJ", name: "Insulin Mixtard 30/70 100IU/ml", genericName: "Human insulin", category: "Diabetes Care", manufacturer: "Novartis", strength: "100IU/ml", dosageForm: "INJECTION", route: "SUBCUTANEOUS", unit: "vial", packSize: "10ml vial", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 165, purchasePrice: 118, reorderLevel: 12, registrationNumber: "FDA/INS/2022/701", registrationStatus: "REGISTERED", storage: "REFRIGERATED" },
  { sku: "GLC-STRIP", name: "Glucose Test Strips", category: "Diabetes Care", manufacturer: "Sanofi", productType: "NON_MEDICINE", unit: "strip", packSize: "50 strips", sellingPrice: 128, purchasePrice: 92, reorderLevel: 10, registrationNumber: "FDA/MD/2021/088", registrationStatus: "REGISTERED" },
  { sku: "CET-10-TAB", name: "Cetirizine 10mg Tablets", genericName: "Cetirizine hydrochloride", category: "Antihistamines", manufacturer: "Kinapharma", strength: "10mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", sellingPrice: 20, purchasePrice: 11, reorderLevel: 60, registrationNumber: "FDA/CET/2021/733", registrationStatus: "REGISTERED" },
  { sku: "LOR-10-TAB", name: "Loratadine 10mg Tablets", genericName: "Loratadine", category: "Antihistamines", manufacturer: "M&G Pharmaceuticals", strength: "10mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", sellingPrice: 24, purchasePrice: 14, reorderLevel: 40, registrationNumber: "FDA/LOR/2020/377", registrationStatus: "REGISTERED" },
  { sku: "CHL-4-TAB", name: "Chlorpheniramine 4mg Tablets", genericName: "Chlorpheniramine maleate", category: "Antihistamines", manufacturer: "Ernest Chemists", strength: "4mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", sellingPrice: 15, purchasePrice: 8, reorderLevel: 50, registrationNumber: "FDA/CHL/2018/092", registrationStatus: "REGISTERED" },
  { sku: "OME-20-CAP", name: "Omeprazole 20mg Capsules", genericName: "Omeprazole", category: "Gastrointestinal", manufacturer: "Danadams Pharmaceuticals", strength: "20mg", dosageForm: "CAPSULE", route: "ORAL", unit: "capsule", packSize: "30 capsules", prescriptionClass: "PHARMACY_ONLY", sellingPrice: 48, purchasePrice: 30, reorderLevel: 36, registrationNumber: "FDA/OME/2021/508", registrationStatus: "REGISTERED" },
  { sku: "ANT-200-SUS", name: "Antacid Suspension", genericName: "Aluminium hydroxide + magnesium hydroxide", category: "Gastrointestinal", manufacturer: "Kinapharma", strength: "200ml", dosageForm: "SUSPENSION", route: "ORAL", unit: "bottle", packSize: "200ml", sellingPrice: 26, purchasePrice: 15, reorderLevel: 30, registrationNumber: "FDA/ANT/2019/180", registrationStatus: "REGISTERED" },
  { sku: "ORS-SACHET", name: "Oral Rehydration Salts Sachets", genericName: "Oral rehydration salts", category: "Gastrointestinal", manufacturer: "Intravenous Infusions Ghana", dosageForm: "POWDER", route: "ORAL", unit: "sachet", packSize: "20 sachets", sellingPrice: 12, purchasePrice: 6.5, reorderLevel: 80, registrationNumber: "FDA/ORS/2020/011", registrationStatus: "REGISTERED" },
  { sku: "VTC-500-TAB", name: "Vitamin C 500mg Tablets", genericName: "Ascorbic acid", category: "Vitamins & Supplements", manufacturer: "Ernest Chemists", strength: "500mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", sellingPrice: 16, purchasePrice: 9, reorderLevel: 60, registrationNumber: "FDA/VTC/2021/660", registrationStatus: "REGISTERED" },
  { sku: "MVT-SYR", name: "Multivitamin Syrup", genericName: "Multivitamins", category: "Vitamins & Supplements", manufacturer: "M&G Pharmaceuticals", dosageForm: "SYRUP", route: "ORAL", unit: "bottle", packSize: "200ml", sellingPrice: 32, purchasePrice: 19, reorderLevel: 30, registrationNumber: "FDA/MVT/2020/455", registrationStatus: "REGISTERED" },
  { sku: "FER-200-TAB", name: "Ferrous Sulphate 200mg Tablets", genericName: "Ferrous sulphate", category: "Vitamins & Supplements", manufacturer: "Kinapharma", strength: "200mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", sellingPrice: 14, purchasePrice: 7.5, reorderLevel: 60, registrationNumber: "FDA/FER/2019/320", registrationStatus: "REGISTERED" },
  { sku: "FOL-5-TAB", name: "Folic Acid 5mg Tablets", genericName: "Folic acid", category: "Vitamins & Supplements", manufacturer: "Danadams Pharmaceuticals", strength: "5mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "100 tablets", sellingPrice: 12, purchasePrice: 6, reorderLevel: 60, registrationNumber: "FDA/FOL/2021/214", registrationStatus: "REGISTERED" },
  { sku: "ZNC-20-TAB", name: "Zinc Sulphate 20mg Tablets", genericName: "Zinc sulphate", category: "Vitamins & Supplements", manufacturer: "Ernest Chemists", strength: "20mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", sellingPrice: 18, purchasePrice: 10, reorderLevel: 40, registrationNumber: "FDA/ZNC/2022/503", registrationStatus: "REGISTERED" },
  { sku: "HC-1-CRM", name: "Hydrocortisone Cream 1%", genericName: "Hydrocortisone", category: "Dermatology", manufacturer: "GSK Ghana", strength: "1%", dosageForm: "CREAM", route: "TOPICAL", unit: "tube", packSize: "15g", prescriptionClass: "PHARMACY_ONLY", sellingPrice: 22, purchasePrice: 13, reorderLevel: 24, registrationNumber: "FDA/HC/2020/131", registrationStatus: "REGISTERED" },
  { sku: "CLO-1-CRM", name: "Clotrimazole Cream 1%", genericName: "Clotrimazole", category: "Dermatology", manufacturer: "M&G Pharmaceuticals", strength: "1%", dosageForm: "CREAM", route: "TOPICAL", unit: "tube", packSize: "20g", sellingPrice: 25, purchasePrice: 14.5, reorderLevel: 24, registrationNumber: "FDA/CLO/2021/287", registrationStatus: "REGISTERED" },
  { sku: "GEN-EYE-DRP", name: "Gentamicin Eye Drops 0.3%", genericName: "Gentamicin", category: "Dermatology", manufacturer: "Kinapharma", strength: "0.3%", dosageForm: "DROPS", route: "OPHTHALMIC", unit: "bottle", packSize: "10ml", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 18, purchasePrice: 10, reorderLevel: 20, registrationNumber: "FDA/GEN/2019/404", registrationStatus: "REGISTERED" },
  { sku: "SAL-100-INH", name: "Salbutamol Inhaler 100mcg", genericName: "Salbutamol", category: "Respiratory", manufacturer: "GSK Ghana", strength: "100mcg/dose", dosageForm: "INHALER", route: "INHALATION", unit: "inhaler", packSize: "200 doses", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 88, purchasePrice: 58, reorderLevel: 12, registrationNumber: "FDA/SAL/2021/390", registrationStatus: "REGISTERED" },
  { sku: "PRD-5-TAB", name: "Prednisolone 5mg Tablets", genericName: "Prednisolone", category: "Respiratory", manufacturer: "Danadams Pharmaceuticals", strength: "5mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "PRESCRIPTION_ONLY", sellingPrice: 20, purchasePrice: 11, reorderLevel: 30, registrationNumber: "FDA/PRD/2020/276", registrationStatus: "REGISTERED" },
  { sku: "DZP-5-TAB", name: "Diazepam 5mg Tablets", genericName: "Diazepam", category: "Analgesics & Pain Relief", manufacturer: "M&G Pharmaceuticals", strength: "5mg", dosageForm: "TABLET", route: "ORAL", unit: "tablet", packSize: "30 tablets", prescriptionClass: "CONTROLLED", sellingPrice: 26, purchasePrice: 15, reorderLevel: 12, registrationNumber: "FDA/DZP/2020/099", registrationStatus: "REGISTERED", controlled: true },
  { sku: "GLV-BOX", name: "Examination Gloves (Latex, Medium)", category: "Medical Supplies", manufacturer: "Intravenous Infusions Ghana", productType: "NON_MEDICINE", unit: "box", packSize: "100 gloves", sellingPrice: 75, purchasePrice: 48, reorderLevel: 10, registrationNumber: "FDA/MD/2022/114", registrationStatus: "REGISTERED" },
  { sku: "MSK-BOX", name: "Surgical Face Masks", category: "Medical Supplies", manufacturer: "Intravenous Infusions Ghana", productType: "NON_MEDICINE", unit: "box", packSize: "50 masks", sellingPrice: 32, purchasePrice: 18, reorderLevel: 10, registrationNumber: "FDA/MD/2021/076", registrationStatus: "REGISTERED" },
  { sku: "THM-DIG", name: "Digital Thermometer", category: "Medical Supplies", manufacturer: "Sanofi", productType: "NON_MEDICINE", unit: "unit", packSize: "1 unit", sellingPrice: 65, purchasePrice: 38, reorderLevel: 5, registrationNumber: "FDA/MD/2020/331", registrationStatus: "REGISTERED" },
  { sku: "BPM-DIG", name: "Automatic Blood Pressure Monitor", category: "Medical Supplies", manufacturer: "Sanofi", productType: "NON_MEDICINE", unit: "unit", packSize: "1 unit", sellingPrice: 420, purchasePrice: 295, reorderLevel: 3, registrationNumber: "FDA/MD/2021/402", registrationStatus: "REGISTERED" },
  { sku: "SYR-INS", name: "Insulin Syringes 1ml", category: "Medical Supplies", manufacturer: "Intravenous Infusions Ghana", productType: "NON_MEDICINE", unit: "box", packSize: "100 syringes", sellingPrice: 55, purchasePrice: 32, reorderLevel: 8, registrationNumber: "FDA/MD/2020/219", registrationStatus: "REGISTERED" },
  { sku: "DIA-BABY", name: "Baby Diapers Medium", category: "Mother & Baby", manufacturer: "Unilever Ghana", productType: "NON_MEDICINE", unit: "pack", packSize: "40 pieces", sellingPrice: 95, purchasePrice: 68, reorderLevel: 8 },
  { sku: "INF-FORM", name: "Infant Formula Stage 1 400g", category: "Mother & Baby", manufacturer: "Unilever Ghana", productType: "NON_MEDICINE", unit: "tin", packSize: "400g", sellingPrice: 78, purchasePrice: 55, reorderLevel: 10, registrationNumber: "FDA/FD/2021/553", registrationStatus: "REGISTERED" },
  { sku: "SAN-PAD", name: "Sanitary Pads Regular", category: "Personal Care", manufacturer: "Unilever Ghana", productType: "NON_MEDICINE", unit: "pack", packSize: "10 pads", sellingPrice: 22, purchasePrice: 13, reorderLevel: 15 },
  { sku: "HND-SAN", name: "Hand Sanitizer 500ml", category: "Personal Care", manufacturer: "Unilever Ghana", productType: "NON_MEDICINE", unit: "bottle", packSize: "500ml", sellingPrice: 35, purchasePrice: 21, reorderLevel: 12 },
  { sku: "SPR-SRG", name: "Surgical Spirit 200ml", category: "Medical Supplies", manufacturer: "Kinapharma", productType: "NON_MEDICINE", unit: "bottle", packSize: "200ml", sellingPrice: 24, purchasePrice: 13.5, reorderLevel: 10 },
  { sku: "CTN-WOL", name: "Cotton Wool Roll 100g", category: "Medical Supplies", manufacturer: "Intravenous Infusions Ghana", productType: "NON_MEDICINE", unit: "roll", packSize: "100g", sellingPrice: 18, purchasePrice: 9.5, reorderLevel: 10 },
  { sku: "CREP-BND", name: "Crepe Bandage 10cm", category: "Medical Supplies", manufacturer: "Intravenous Infusions Ghana", productType: "NON_MEDICINE", unit: "roll", packSize: "10cm x 4m", sellingPrice: 28, purchasePrice: 15, reorderLevel: 10 },
  { sku: "PRG-TEST", name: "Pregnancy Test Kit", category: "Mother & Baby", manufacturer: "Sanofi", productType: "NON_MEDICINE", unit: "kit", packSize: "1 kit", sellingPrice: 30, purchasePrice: 17, reorderLevel: 8, registrationNumber: "FDA/MD/2022/611", registrationStatus: "REGISTERED" },
];

const CUSTOMERS = [
  { number: "CUS-0001", name: "Walk-in Customer", category: "WALK_IN" as const },
  { number: "CUS-0002", name: "Kofi Adu", phone: "+233 24 111 2233", category: "REGULAR" as const },
  { number: "CUS-0003", name: "Akua Serwaa", phone: "+233 20 555 6677", category: "REGULAR" as const },
  { number: "CUS-0004", name: "Yaa Asantewaa", phone: "+233 27 888 9900", category: "REGULAR" as const },
  { number: "CUS-0005", name: "Kwesi Appiah", phone: "+233 24 444 5566", category: "REGULAR" as const },
  { number: "CUS-0006", name: "Adjoa Nyarko", phone: "+233 26 333 4455", category: "REGULAR" as const },
  { number: "CUS-0007", name: "Tema Oil Refinery Ltd", phone: "+233 30 330 1122", email: "clinic@tor.com.gh", category: "CORPORATE" as const, creditLimit: 5000 },
  { number: "CUS-0008", name: "Ghana Ports & Harbours Authority", phone: "+233 30 222 4455", email: "health@gpha.com.gh", category: "CORPORATE" as const, creditLimit: 8000 },
  { number: "CUS-0009", name: "Ecobank Ghana Staff Clinic", phone: "+233 30 269 0000", category: "CORPORATE" as const, creditLimit: 3000 },
  { number: "CUS-0010", name: "Mavora Staff Account", category: "STAFF" as const, creditLimit: 800 },
  { number: "CUS-0011", name: "Mensah Family", phone: "+233 24 777 8899", category: "REGULAR" as const },
  { number: "CUS-0012", name: "Nii Armah", phone: "+233 20 101 2020", category: "REGULAR" as const },
];

const PATIENTS = [
  { reference: "PAT-0001", firstName: "Kofi", lastName: "Adu", gender: "MALE" as const, phone: "+233 24 111 2233", customerNumber: "CUS-0002", dateOfBirth: "1985-04-12" },
  { reference: "PAT-0002", firstName: "Akua", lastName: "Serwaa", gender: "FEMALE" as const, phone: "+233 20 555 6677", customerNumber: "CUS-0003", dateOfBirth: "1992-11-03" },
  { reference: "PAT-0003", firstName: "Yaw", lastName: "Asante", gender: "MALE" as const, phone: "+233 27 888 9900", customerNumber: "CUS-0004", dateOfBirth: "1958-07-21" },
  { reference: "PAT-0004", firstName: "Esi", lastName: "Amankwah", gender: "FEMALE" as const, customerNumber: "CUS-0011", dateOfBirth: "2016-02-09" },
  { reference: "PAT-0005", firstName: "Nii", lastName: "Armah", gender: "MALE" as const, phone: "+233 20 101 2020", customerNumber: "CUS-0012", dateOfBirth: "1979-09-30" },
  { reference: "PAT-0006", firstName: "Mary", lastName: "Tetteh", gender: "FEMALE" as const, dateOfBirth: "2001-01-18" },
];

async function main() {
  console.log("Seeding Mavora Pharmacy…");

  // ---------------------------------------------------------------- identity
  const passwordHash = await hashPassword(PASSWORD);

  const roleIdByKey = new Map<string, string>();

  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: { name: permission.name, group: permission.group },
      create: { key: permission.key, name: permission.name, group: permission.group },
    });
  }

  const permissionRows = await prisma.permission.findMany({ select: { id: true, key: true } });
  const permissionIdByKey = new Map(permissionRows.map((row) => [row.key, row.id]));

  for (const preset of ROLE_PRESETS) {
    const role = await prisma.role.upsert({
      where: { key: preset.key },
      update: { name: preset.name, description: preset.description, isSystem: true },
      create: { key: preset.key, name: preset.name, description: preset.description, isSystem: true },
    });

    roleIdByKey.set(preset.key, role.id);

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: preset.permissions.map((key) => ({
        roleId: role.id,
        permissionId: permissionIdByKey.get(key)!,
      })),
      skipDuplicates: true,
    });
  }

  for (const staff of STAFF) {
    const userId = `usr_${staff.key}`;

    await prisma.user.upsert({
      where: { email: staff.email },
      update: {
        name: staff.name,
        jobTitle: staff.jobTitle,
        staffNumber: staff.staffNumber,
        isActive: true,
      },
      create: {
        id: userId,
        name: staff.name,
        email: staff.email,
        emailVerified: true,
        phone: "+233 24 000 0000",
        jobTitle: staff.jobTitle,
        staffNumber: staff.staffNumber,
        isActive: true,
      },
    });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: staff.email } });

    await prisma.account.upsert({
      where: { id: `acc_${staff.key}` },
      update: { password: passwordHash },
      create: {
        id: `acc_${staff.key}`,
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: passwordHash,
      },
    });

    const roleId = roleIdByKey.get(staff.role)!;
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId } },
      update: {},
      create: { userId: user.id, roleId },
    });

    if ("professional" in staff && staff.professional) {
      await prisma.professionalProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          professionalType: staff.professional,
          councilRegNumber:
            staff.professional === "PHARMACIST" ? "PCG/PH/2019/0442" : "PCG/PT/2021/1108",
          licenseNumber: staff.professional === "PHARMACIST" ? "PCG-LIC-0442" : "PCG-LIC-1108",
          licenseExpiry: atMidnight(240),
          qualification:
            staff.professional === "PHARMACIST"
              ? "Doctor of Pharmacy (PharmD), KNUST"
              : "Diploma in Pharmacy Technology, Korle Bu",
        },
      });
    }
  }

  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@mavora.test" } });

  // ------------------------------------------------------------ configuration
  await prisma.pharmacyProfile.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      name: "Mavora Pharmacy",
      legalName: "Mavora Health Services Ltd",
      licenseNumber: "PHA/GA/2024/0192",
      councilRegistration: "PCG/PHARM/2024/0192",
      tin: "C0011223344",
      phone: "+233 30 274 0000",
      email: "hello@mavora.test",
      address: "12 Liberation Road, Airport Residential Area",
      city: "Accra",
      region: "Greater Accra",
      receiptFooter: "Thank you for choosing Mavora Pharmacy. Get well soon.",
    },
  });

  const settings: [string, unknown, string][] = [
    ["alerts.lowStockThreshold", { value: 10 }, "alerts"],
    ["alerts.expiryWarningDays", { value: 90 }, "alerts"],
    ["sales.allowCredit", { value: true }, "sales"],
    ["sales.discountApprovalPercent", { value: 10 }, "sales"],
    ["tax.vatRate", { value: 0 }, "tax"],
    ["receipt.showNhis", { value: true }, "receipt"],
  ];

  for (const [key, value, group] of settings) {
    await prisma.setting.upsert({
      where: { key },
      update: { value: value as object, group },
      create: { key, value: value as object, group },
    });
  }

  const locations = [
    { id: "loc_main", name: "Main Store", type: "MAIN_STORE" as const, isDefault: true, isSellable: true },
    { id: "loc_dispensary", name: "Dispensary", type: "DISPENSARY" as const, isSellable: true },
    { id: "loc_cold", name: "Cold Room", type: "REFRIGERATOR" as const, isSellable: true },
    { id: "loc_quarantine", name: "Quarantine", type: "QUARANTINE" as const, isSellable: false },
  ];

  for (const location of locations) {
    await prisma.stockLocation.upsert({
      where: { id: location.id },
      update: { name: location.name, type: location.type, isDefault: location.isDefault ?? false, isSellable: location.isSellable },
      create: location,
    });
  }

  for (const [index, name] of CATEGORIES.entries()) {
    await prisma.productCategory.upsert({
      where: { name },
      update: {},
      create: { name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") },
    });
  }

  for (const name of MANUFACTURERS) {
    await prisma.manufacturer.upsert({ where: { name }, update: {}, create: { name } });
  }

  const categoryRows = await prisma.productCategory.findMany();
  const categoryIdByName = new Map(categoryRows.map((row) => [row.name, row.id]));
  const manufacturerRows = await prisma.manufacturer.findMany();
  const manufacturerIdByName = new Map(manufacturerRows.map((row) => [row.name, row.id]));

  for (const supplier of SUPPLIERS) {
    await prisma.supplier.upsert({
      where: { code: supplier.code },
      update: {},
      create: { ...supplier, status: "ACTIVE", email: `${supplier.code.toLowerCase()}@supplier.test` },
    });
  }

  const expenseCategories = ["Rent", "Utilities", "Salaries", "Transport", "Maintenance", "Supplies", "Marketing", "Bank Charges", "Other"];
  for (const name of expenseCategories) {
    await prisma.expenseCategory.upsert({
      where: { name },
      update: {},
      create: { name, isSystem: true },
    });
  }

  const counters: [string, string, number][] = [
    ["sale", "SAL", 1],
    ["purchase_order", "PO", 1],
    ["goods_receipt", "GRN", 1],
    ["prescription", "RX", 1],
    ["sales_return", "SRT", 1],
    ["purchase_return", "PRT", 1],
    ["adjustment", "ADJ", 1],
    ["stock_count", "CNT", 1],
    ["transfer", "TRF", 1],
    ["payment", "PAY", 1],
    ["expense", "EXP", 1],
  ];

  for (const [key, prefix, nextValue] of counters) {
    await prisma.documentCounter.upsert({
      where: { key },
      update: {},
      create: { key, prefix, nextValue },
    });
  }

  await prisma.cashRegister.upsert({
    where: { name: "Front Counter" },
    update: {},
    create: { name: "Front Counter", locationId: "loc_dispensary" },
  });

  // ------------------------------------------------------------------ catalogue
  const productIdBySku = new Map<string, string>();

  for (const product of PRODUCTS) {
    const data = {
      name: product.name,
      genericName: product.genericName ?? null,
      sku: product.sku,
      categoryId: categoryIdByName.get(product.category) ?? null,
      manufacturerId: product.manufacturer ? manufacturerIdByName.get(product.manufacturer) ?? null : null,
      productType: product.productType ?? "MEDICINE",
      prescriptionClass: product.prescriptionClass ?? "OTC",
      strength: product.strength ?? null,
      dosageForm: product.dosageForm ?? null,
      route: product.route ?? null,
      unit: product.unit,
      packSize: product.packSize ?? null,
      storageCondition: product.storage ?? "AMBIENT",
      reorderLevel: product.reorderLevel,
      sellingPrice: product.sellingPrice,
      purchasePrice: product.purchasePrice,
      registrationNumber: product.registrationNumber ?? null,
      registrationStatus: product.registrationStatus ?? "UNREGISTERED",
      registrationExpiry: product.registrationNumber ? atMidnight(400) : null,
    };

    const saved = await prisma.product.upsert({
      where: { sku: product.sku },
      update: data,
      create: data,
    });

    productIdBySku.set(product.sku, saved.id);

    await prisma.productBarcode.upsert({
      where: { barcode: `200${String(PRODUCTS.indexOf(product) + 1).padStart(9, "0")}` },
      update: {},
      create: {
        barcode: `200${String(PRODUCTS.indexOf(product) + 1).padStart(9, "0")}`,
        productId: saved.id,
        isPrimary: true,
      },
    });
  }

  // ----------------------------------------------------------------- inventory
  const existingBatches = await prisma.stockBatch.count();

  if (existingBatches === 0) {
    for (const [index, product] of PRODUCTS.entries()) {
      const productId = productIdBySku.get(product.sku)!;

      // Leave a few products out of stock on purpose.
      if (index % 9 === 8) continue;

      const isColdChain = product.storage === "REFRIGERATED";
      const primaryLocation = isColdChain ? "loc_cold" : "loc_main";
      const primaryExpiry = atMidnight(240 + (index % 8) * 45);
      const primaryQty = 40 + (index % 6) * 25;

      type BatchPlan = {
        suffix: string;
        locationId: string;
        expiryDate: Date;
        quantity: number;
        status: "ACTIVE" | "EXPIRED" | "QUARANTINED";
        sellingPrice: number;
      };

      const batchPlans: BatchPlan[] = [
        {
          suffix: "A",
          locationId: primaryLocation,
          expiryDate: primaryExpiry,
          quantity: primaryQty,
          status: "ACTIVE" as const,
          sellingPrice: product.sellingPrice,
        },
        {
          suffix: "B",
          locationId: "loc_dispensary",
          expiryDate: atMidnight(25 + (index % 7) * 14),
          quantity: 18 + (index % 4) * 12,
          status: "ACTIVE" as const,
          sellingPrice: product.sellingPrice,
        },
      ];

      if (index % 11 === 0) {
        batchPlans.push({
          suffix: "E",
          locationId: "loc_main",
          expiryDate: atMidnight(-12 - (index % 5)),
          quantity: 24,
          status: "EXPIRED" as const,
          sellingPrice: product.sellingPrice,
        });
      }

      if (index % 13 === 0) {
        batchPlans.push({
          suffix: "Q",
          locationId: "loc_quarantine",
          expiryDate: atMidnight(300),
          quantity: 30,
          status: "QUARANTINED" as const,
          sellingPrice: product.sellingPrice,
        });
      }

      if (index % 7 === 3) {
        batchPlans[0].quantity = 6;
      }

      for (const plan of batchPlans) {
        const batchNumber = `BN-${String(index + 1).padStart(3, "0")}-${plan.suffix}`;

        const batch = await prisma.stockBatch.upsert({
          where: {
            productId_batchNumber_expiryDate_locationId: {
              productId,
              batchNumber,
              expiryDate: plan.expiryDate,
              locationId: plan.locationId,
            },
          },
          update: {},
          create: {
            batchNumber,
            productId,
            locationId: plan.locationId,
            expiryDate: plan.expiryDate,
            manufacturingDate: atMidnight(-300),
            receivedQty: plan.quantity,
            availableQty: plan.quantity,
            unitCost: product.purchasePrice,
            sellingPrice: plan.sellingPrice,
            status: plan.status,
            receivedAt: daysAgo(30 + index),
          },
        });

        await prisma.stockMovement.upsert({
          where: { reference: `SEED-IN-${batchNumber}` },
          update: {},
          create: {
            reference: `SEED-IN-${batchNumber}`,
            productId,
            batchId: batch.id,
            locationId: plan.locationId,
            type: "RECEIPT",
            quantityIn: plan.quantity,
            balanceAfter: plan.quantity,
            unitCost: product.purchasePrice,
            sourceType: "Seed",
            sourceId: batch.id,
            reason: "Opening stock",
            userId: owner.id,
            createdAt: daysAgo(30 + index),
          },
        });
      }
    }
  }

  // -------------------------------------------------------- customers/patients
  const customerIdByNumber = new Map<string, string>();

  for (const customer of CUSTOMERS) {
    const saved = await prisma.customer.upsert({
      where: { number: customer.number },
      update: {},
      create: {
        number: customer.number,
        name: customer.name,
        phone: "phone" in customer ? customer.phone : null,
        email: "email" in customer ? customer.email : null,
        category: customer.category,
        creditLimit: "creditLimit" in customer ? customer.creditLimit : 0,
        nhisNumber: null,
      },
    });
    customerIdByNumber.set(customer.number, saved.id);
  }

  for (const patient of PATIENTS) {
    await prisma.patient.upsert({
      where: { reference: patient.reference },
      update: {},
      create: {
        reference: patient.reference,
        firstName: patient.firstName,
        lastName: patient.lastName,
        gender: patient.gender,
        phone: patient.phone ?? null,
        dateOfBirth: new Date(`${patient.dateOfBirth}T00:00:00.000Z`),
        customerId: patient.customerNumber ? customerIdByNumber.get(patient.customerNumber) : null,
      },
    });
  }

  // -------------------------------------------------------------- demo sales
  const existingSales = await prisma.sale.count();

  if (existingSales === 0) {
    const cashier = await prisma.user.findUniqueOrThrow({ where: { email: "cashier@mavora.test" } });

    const sales = [
      {
        number: "SAL-2026-000001",
        daysAgo: 2,
        customer: "CUS-0002",
        items: [
          { sku: "PCM-500-TAB", qty: 10 },
          { sku: "VTC-500-TAB", qty: 10 },
        ],
        payments: [{ method: "CASH" as const, amount: "auto" }],
      },
      {
        number: "SAL-2026-000002",
        daysAgo: 1,
        customer: "CUS-0003",
        items: [
          { sku: "AMX-500-CAP", qty: 15 },
          { sku: "ORS-SACHET", qty: 5 },
        ],
        payments: [
          { method: "MTN_MOMO" as const, amount: 500 },
          { method: "CASH" as const, amount: "auto" },
        ],
      },
      {
        number: "SAL-2026-000003",
        daysAgo: 1,
        customer: "CUS-0007",
        items: [{ sku: "BPM-DIG", qty: 2 }],
        payments: [{ method: "CUSTOMER_CREDIT" as const, amount: "auto" }],
      },
    ];

    for (const saleSeed of sales) {
      const customerId = customerIdByNumber.get(saleSeed.customer) ?? null;
      const soldAt = daysAgo(saleSeed.daysAgo, 11);

      const lines = saleSeed.items.map((item) => {
        const product = PRODUCTS.find((entry) => entry.sku === item.sku)!;
        return {
          productId: productIdBySku.get(item.sku)!,
          description: product.name,
          quantity: item.qty,
          unitPrice: product.sellingPrice,
          unitCost: product.purchasePrice,
          lineTotal: Math.round(product.sellingPrice * item.qty * 100) / 100,
        };
      });

      const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
      const total = Math.round(subtotal * 100) / 100;
      const isCredit = saleSeed.payments.some((payment) => payment.method === "CUSTOMER_CREDIT");
      const amountPaid = isCredit ? 0 : total;

      const sale = await prisma.sale.create({
        data: {
          number: saleSeed.number,
          customerId,
          cashierId: cashier.id,
          status: isCredit ? "CREDIT" : "COMPLETED",
          subtotal: subtotal,
          total: total,
          amountPaid: amountPaid,
          balanceDue: total - amountPaid,
          soldAt,
          createdAt: soldAt,
          items: {
            create: lines.map((line) => ({
              productId: line.productId,
              description: line.description,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              lineTotal: line.lineTotal,
              unitCost: line.unitCost,
            })),
          },
        },
        include: { items: true },
      });

      let paymentIndex = 0;
      for (const payment of saleSeed.payments) {
        const amount =
          payment.amount === "auto"
            ? Math.max(0, total - saleSeed.payments.filter((p) => p.amount !== "auto").reduce((sum, p) => sum + Number(p.amount), 0))
            : Number(payment.amount);

        if (amount <= 0) continue;

        paymentIndex += 1;
        await prisma.payment.create({
          data: {
            reference: `PAY-${saleSeed.number}-${paymentIndex}`,
            saleId: sale.id,
            customerId,
            method: payment.method,
            amount,
            status: "CONFIRMED",
            paidAt: soldAt,
            createdAt: soldAt,
            recordedById: cashier.id,
          },
        });
      }

      for (const [lineIndex, line] of lines.entries()) {
        const saleItem = sale.items[lineIndex];

        const batches = await prisma.stockBatch.findMany({
          where: { productId: line.productId, status: "ACTIVE", availableQty: { gt: 0 } },
          orderBy: { expiryDate: "asc" },
        });

        let remaining = line.quantity;
        for (const batch of batches) {
          if (remaining <= 0) break;
          const take = Math.min(remaining, Number(batch.availableQty));
          remaining -= take;

          const updated = await prisma.stockBatch.update({
            where: { id: batch.id },
            data: { availableQty: { decrement: take } },
          });

          await prisma.saleItemBatch.create({
            data: {
              saleItemId: saleItem.id,
              batchId: batch.id,
              quantity: take,
              unitCost: batch.unitCost,
              unitPrice: line.unitPrice,
            },
          });

          await prisma.stockMovement.create({
            data: {
              reference: `SEED-OUT-${saleSeed.number}-${saleItem.id}-${batch.id.slice(-4)}`,
              productId: line.productId,
              batchId: batch.id,
              locationId: batch.locationId,
              type: "SALE",
              quantityOut: take,
              balanceAfter: updated.availableQty,
              unitCost: batch.unitCost,
              sourceType: "Sale",
              sourceId: sale.id,
              userId: cashier.id,
              createdAt: soldAt,
            },
          });
        }
      }

      if (isCredit && customerId) {
        await prisma.customer.update({
          where: { id: customerId },
          data: { balance: { increment: total } },
        });
      }

      await prisma.documentCounter.update({
        where: { key: "sale" },
        data: { nextValue: { increment: 1 } },
      });
    }
  }

  // ------------------------------------------------------------ notifications
  const notificationCount = await prisma.notification.count();

  if (notificationCount === 0) {
    await prisma.notification.createMany({
      data: [
        {
          type: "inventory.expiry",
          severity: "WARNING",
          title: "Batches expiring within 90 days",
          message: "12 batches are within the 90-day expiry window. Review them before they become unsellable.",
          entityType: "StockBatch",
          createdAt: daysAgo(1),
        },
        {
          type: "inventory.low_stock",
          severity: "INFO",
          title: "Low stock items detected",
          message: "Several fast-moving products are at or below their reorder level.",
          createdAt: daysAgo(1),
        },
        {
          type: "sales.credit",
          severity: "INFO",
          title: "Outstanding customer credit",
          message: "One corporate account has an outstanding balance.",
          createdAt: daysAgo(0),
        },
      ],
    });
  }

  await prisma.auditLog.create({
    data: {
      actorId: owner.id,
      actorName: owner.name,
      action: "seed.completed",
      entityType: "System",
      entityId: "seed",
      summary: "Demo data seeded for local development.",
    },
  });

  const counts = {
    users: await prisma.user.count(),
    products: await prisma.product.count(),
    batches: await prisma.stockBatch.count(),
    customers: await prisma.customer.count(),
    patients: await prisma.patient.count(),
    sales: await prisma.sale.count(),
    movements: await prisma.stockMovement.count(),
  };

  console.log("Seed complete:", counts);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
