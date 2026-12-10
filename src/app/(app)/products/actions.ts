"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { productFormSchema } from "@/lib/validation/product";

import { prisma } from "@/lib/prisma";
import { ActionError, runAction, type ActionState } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth-session";
import type { DosageForm, RouteOfAdministration } from "@/generated/prisma/client";

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function isUniqueViolation(error: unknown, field: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002" &&
    JSON.stringify((error as { meta?: unknown }).meta ?? "").includes(field)
  );
}

async function audit(
  user: CurrentUser,
  action: string,
  productId: string,
  summary: string,
  changes?: Record<string, unknown>,
) {
  await writeAudit(prisma, {
    actorId: user.id,
    actorName: user.name,
    action,
    entityType: "Product",
    entityId: productId,
    summary,
    changes: changes as never,
  });
}

export async function createProduct(formData: FormData): Promise<ActionState> {
  return runAction("product:write", async (user) => {
    const input = productFormSchema.parse(readForm(formData));

    try {
      const product = await prisma.$transaction(async (tx) => {
        const created = await tx.product.create({
          data: {
            name: input.name,
            sku: input.sku.toUpperCase(),
            genericName: input.genericName,
            brandName: input.brandName,
            description: input.description,
            categoryId: input.categoryId,
            manufacturerId: input.manufacturerId,
            productType: input.productType,
            prescriptionClass: input.prescriptionClass,
            strength: input.strength,
            dosageForm: (input.dosageForm as DosageForm | undefined) ?? null,
            route: (input.route as RouteOfAdministration | undefined) ?? null,
            unit: input.unit,
            packSize: input.packSize,
            storageCondition: input.storageCondition,
            reorderLevel: input.reorderLevel,
            sellingPrice: input.sellingPrice,
            purchasePrice: input.purchasePrice,
            registrationNumber: input.registrationNumber,
            registrationStatus: input.registrationStatus,
            registrationExpiry: input.registrationExpiry,
            status: input.status,
            barcodes: input.barcode
              ? { create: { barcode: input.barcode, isPrimary: true } }
              : undefined,
          },
        });

        await writeAudit(tx, {
          actorId: user.id,
          actorName: user.name,
          action: "product.created",
          entityType: "Product",
          entityId: created.id,
          summary: `Created product ${created.name} (${created.sku}).`,
          changes: { sku: created.sku, sellingPrice: created.sellingPrice.toString() },
        });

        return created;
      });

      revalidatePath("/products");
      redirect(`/products/${product.id}`);
    } catch (error) {
      if (isUniqueViolation(error, "sku")) {
        throw new ActionError("That SKU is already used by another product.");
      }
      if (isUniqueViolation(error, "barcode")) {
        throw new ActionError("That barcode is already assigned to another product.");
      }
      throw error;
    }
  }, formData);
}

export async function updateProduct(formData: FormData): Promise<ActionState> {
  return runAction("product:write", async (user) => {
    const id = String(formData.get("id") ?? "");
    if (!id) throw new ActionError("Missing product identifier.");

    const input = productFormSchema.parse(readForm(formData));

    const existing = await prisma.product.findUnique({
      where: { id },
      select: { prescriptionClass: true, name: true },
    });

    if (!existing) throw new ActionError("That product no longer exists.");

    if (
      existing.prescriptionClass !== input.prescriptionClass &&
      !user.permissions.includes("product:classification:change")
    ) {
      throw new ActionError(
        "You cannot change a product's prescription classification. Ask a pharmacist or manager.",
      );
    }

    try {
      await prisma.$transaction(async (tx) => {
        await tx.product.update({
          where: { id },
          data: {
            name: input.name,
            sku: input.sku.toUpperCase(),
            genericName: input.genericName,
            brandName: input.brandName,
            description: input.description,
            categoryId: input.categoryId,
            manufacturerId: input.manufacturerId,
            productType: input.productType,
            prescriptionClass: input.prescriptionClass,
            strength: input.strength,
            dosageForm: (input.dosageForm as DosageForm | undefined) ?? null,
            route: (input.route as RouteOfAdministration | undefined) ?? null,
            unit: input.unit,
            packSize: input.packSize,
            storageCondition: input.storageCondition,
            reorderLevel: input.reorderLevel,
            sellingPrice: input.sellingPrice,
            purchasePrice: input.purchasePrice,
            registrationNumber: input.registrationNumber,
            registrationStatus: input.registrationStatus,
            registrationExpiry: input.registrationExpiry,
            status: input.status,
          },
        });

        if (input.barcode) {
          const primary = await tx.productBarcode.findFirst({
            where: { productId: id, isPrimary: true },
          });
          if (primary) {
            if (primary.barcode !== input.barcode) {
              await tx.productBarcode.update({
                where: { id: primary.id },
                data: { barcode: input.barcode },
              });
            }
          } else {
            await tx.productBarcode.create({
              data: { productId: id, barcode: input.barcode, isPrimary: true },
            });
          }
        }

        await writeAudit(tx, {
          actorId: user.id,
          actorName: user.name,
          action: "product.updated",
          entityType: "Product",
          entityId: id,
          summary: `Updated product ${input.name} (${input.sku.toUpperCase()}).`,
          changes: {
            name: { from: existing.name, to: input.name },
            prescriptionClass: {
              from: existing.prescriptionClass,
              to: input.prescriptionClass,
            },
          },
        });
      });

      revalidatePath("/products");
      revalidatePath(`/products/${id}`);
      redirect(`/products/${id}`);
    } catch (error) {
      if (isUniqueViolation(error, "sku")) {
        throw new ActionError("That SKU is already used by another product.");
      }
      if (isUniqueViolation(error, "barcode")) {
        throw new ActionError("That barcode is already assigned to another product.");
      }
      throw error;
    }
  }, formData);
}

export async function setProductStatus(formData: FormData): Promise<ActionState> {
  return runAction("product:write", async (user) => {
    const id = String(formData.get("id") ?? "");
    const status = String(formData.get("status") ?? "");

    if (!id || !["ACTIVE", "INACTIVE", "DISCONTINUED"].includes(status)) {
      throw new ActionError("Invalid product status change.");
    }

    const product = await prisma.product.update({
      where: { id },
      data: { status: status as "ACTIVE" | "INACTIVE" | "DISCONTINUED" },
      select: { name: true, sku: true, status: true },
    });

    await audit(
      user,
      "product.status_changed",
      id,
      `Changed ${product.name} (${product.sku}) to ${product.status.toLowerCase()}.`,
    );

    revalidatePath("/products");
    revalidatePath(`/products/${id}`);
    return { ok: true, message: `Product marked ${product.status.toLowerCase()}.` };
  }, formData);
}
