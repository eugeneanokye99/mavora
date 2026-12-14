import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PosTerminal } from "./pos-terminal";
import type { PosCustomer, PosPrescription, PosProduct } from "./types";

type ProductRow = {
  id: string;
  name: string;
  sku: string;
  genericName: string | null;
  unit: string;
  sellingPrice: string;
  prescriptionClass: string;
  categoryName: string | null;
  stock: number | string;
};

type PrescriptionRow = {
  id: string;
  reference: string;
  status: string;
  patient: { firstName: string; lastName: string };
  items: { productId: string; quantityPrescribed: unknown; quantityDispensed: unknown }[];
};

async function PosContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePagePermission("sale:create");
  const filters = await searchParams;

  const requestedPrescription = Array.isArray(filters.prescription)
    ? filters.prescription[0]
    : filters.prescription;

  const canReadPrescriptions = userCan(user, "prescription:read");

  const professional = await prisma.professionalProfile.findUnique({
    where: { userId: user.id },
    select: { professionalType: true, isActive: true },
  });
  const canDispenseControlled =
    userCan(user, "prescription:dispense") &&
    professional !== null &&
    professional.professionalType === "PHARMACIST" &&
    professional.isActive;

  const [productRows, customerRows, prescriptionRows, profile] = await Promise.all([
    prisma.$queryRaw<ProductRow[]>`
      SELECT p.id, p.name, p.sku, p."genericName", p.unit,
             p."sellingPrice"::text AS "sellingPrice",
             p."prescriptionClass"::text AS "prescriptionClass",
             c.name AS "categoryName",
             COALESCE(SUM(b."availableQty") FILTER (
               WHERE b.status = 'ACTIVE'
                 AND b."expiryDate" > CURRENT_DATE
                 AND b."locationId" IN (
                   SELECT id FROM "StockLocation" WHERE "isSellable" = true AND "isActive" = true
                 )
             ), 0)::float8 AS stock
      FROM "Product" p
      LEFT JOIN "StockBatch" b ON b."productId" = p.id
      LEFT JOIN "ProductCategory" c ON c.id = p."categoryId"
      WHERE p.status = 'ACTIVE'
      GROUP BY p.id, c.name
      HAVING COALESCE(SUM(b."availableQty") FILTER (
               WHERE b.status = 'ACTIVE'
                 AND b."expiryDate" > CURRENT_DATE
                 AND b."locationId" IN (
                   SELECT id FROM "StockLocation" WHERE "isSellable" = true AND "isActive" = true
                 )
             ), 0) > 0
      ORDER BY p.name ASC
    `,
    prisma.customer.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      take: 200,
      select: {
        id: true,
        name: true,
        phone: true,
        creditLimit: true,
        balance: true,
      },
    }),
    canReadPrescriptions
      ? prisma.prescription.findMany({
          where: {
            status: { in: ["RECEIVED", "VERIFIED", "PARTIALLY_DISPENSED"] },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            reference: true,
            status: true,
            patient: { select: { firstName: true, lastName: true } },
            items: {
              select: {
                productId: true,
                quantityPrescribed: true,
                quantityDispensed: true,
              },
            },
          },
        })
      : Promise.resolve<PrescriptionRow[]>([]),
    prisma.pharmacyProfile.findUnique({
      where: { id: "default" },
      select: { discountApprovalPercent: true },
    }),
  ]);

  const products: PosProduct[] = productRows.map((row) => ({
    id: row.id,
    name: row.name,
    sku: row.sku,
    genericName: row.genericName,
    unit: row.unit,
    sellingPrice: row.sellingPrice,
    stock: Number(row.stock),
    prescriptionClass: row.prescriptionClass as PosProduct["prescriptionClass"],
    categoryName: row.categoryName,
  }));

  const customers: PosCustomer[] = customerRows.map((customer) => ({
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    creditLimit: customer.creditLimit.toString(),
    balance: customer.balance.toString(),
  }));

  const prescriptions: PosPrescription[] = prescriptionRows
    .map((prescription) => {
      const items = prescription.items
        .map((item) => ({
          productId: item.productId,
          remaining:
            Math.round(
              (Number(item.quantityPrescribed) - Number(item.quantityDispensed)) * 1000,
            ) / 1000,
        }))
        .filter((item) => item.remaining > 0);

      return {
        id: prescription.id,
        reference: prescription.reference,
        status: prescription.status,
        patientName: `${prescription.patient.firstName} ${prescription.patient.lastName}`,
        productIds: items.map((item) => item.productId),
        items,
      };
    })
    .filter((prescription) => prescription.items.length > 0);

  const initialPrescriptionId = prescriptions.some(
    (prescription) => prescription.id === requestedPrescription,
  )
    ? requestedPrescription
    : undefined;

  return (
    <div className="space-y-4 pb-16 lg:pb-0">
      <PageHeader
        title="Point of sale"
        description={`Sell stock at the counter. Signed in as ${user.name}.`}
      />

      <PosTerminal
        products={products}
        customers={customers}
        prescriptions={prescriptions}
        initialPrescriptionId={initialPrescriptionId}
        cashierName={user.name}
        canDiscount={userCan(user, "sale:discount")}
        canOverrideDiscount={userCan(user, "sale:discount:override")}
        canCredit={userCan(user, "sale:credit")}
        canDispenseControlled={canDispenseControlled}
        discountLimit={Number(profile?.discountApprovalPercent ?? 10)}
      />
    </div>
  );
}

export default function PosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
            <Skeleton className="h-[28rem] w-full rounded-xl" />
            <Skeleton className="h-[28rem] w-full rounded-xl" />
          </div>
        </div>
      }
    >
      <PosContent searchParams={searchParams} />
    </Suspense>
  );
}
