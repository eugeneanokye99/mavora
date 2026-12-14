import "server-only";

import { prisma } from "@/lib/prisma";
import type {
  PrescriptionPatientOption,
  PrescriptionProductOption,
} from "./prescription-form";

/**
 * Shared option loaders for the prescription form. Only active medicines can
 * be prescribed, and patients are listed alphabetically by surname.
 */
export async function loadPatientOptions(): Promise<PrescriptionPatientOption[]> {
  return prisma.patient.findMany({
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 500,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      reference: true,
      phone: true,
    },
  });
}

export async function loadProductOptions(): Promise<PrescriptionProductOption[]> {
  const products = await prisma.product.findMany({
    where: { status: "ACTIVE" },
    orderBy: { name: "asc" },
    take: 1000,
    select: {
      id: true,
      name: true,
      sku: true,
      unit: true,
      sellingPrice: true,
      purchasePrice: true,
      prescriptionClass: true,
    },
  });

  return products.map((product) => ({
    id: product.id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    sellingPrice: product.sellingPrice.toString(),
    purchasePrice: product.purchasePrice.toString(),
    prescriptionClass: product.prescriptionClass,
  }));
}
