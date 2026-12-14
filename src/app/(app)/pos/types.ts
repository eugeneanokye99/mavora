export type PosPrescriptionClass =
  | "OTC"
  | "PHARMACY_ONLY"
  | "PRESCRIPTION_ONLY"
  | "CONTROLLED";

export type PosProduct = {
  id: string;
  name: string;
  sku: string;
  genericName: string | null;
  unit: string;
  sellingPrice: string;
  stock: number;
  prescriptionClass: PosPrescriptionClass;
  categoryName: string | null;
};

export type PosCustomer = {
  id: string;
  name: string;
  phone: string | null;
  creditLimit: string;
  balance: string;
};

export type PosPrescription = {
  id: string;
  reference: string;
  status: string;
  patientName: string;
  productIds: string[];
  items: { productId: string; remaining: number }[];
};
