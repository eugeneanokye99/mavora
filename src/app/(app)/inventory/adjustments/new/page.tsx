import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDate, formatQuantity, toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { AdjustmentForm, type AdjustmentBatchOption } from "./adjustment-form";

async function NewAdjustmentContent() {
  await requirePagePermission("inventory:adjust");

  const batches = await prisma.stockBatch.findMany({
    where: {
      status: { in: ["ACTIVE", "QUARANTINED", "EXPIRED", "DAMAGED"] },
      availableQty: { gt: 0 },
    },
    orderBy: [{ product: { name: "asc" } }, { expiryDate: "asc" }],
    select: {
      id: true,
      batchNumber: true,
      expiryDate: true,
      availableQty: true,
      status: true,
      product: { select: { name: true, unit: true } },
      location: { select: { name: true } },
    },
  });

  const options: AdjustmentBatchOption[] = batches.map((batch) => ({
    id: batch.id,
    label: `${batch.product.name} · ${batch.batchNumber} · exp ${formatDate(batch.expiryDate)} · ${formatQuantity(batch.availableQty)} ${batch.product.unit}${
      batch.status === "ACTIVE" ? "" : ` · ${batch.status.toLowerCase()}`
    }`,
    productName: batch.product.name,
    batchNumber: batch.batchNumber,
    unit: batch.product.unit,
    location: batch.location.name,
    status: batch.status,
    availableQty: toNumber(batch.availableQty),
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="New stock adjustment"
        description="Write off or correct shelf stock. Nothing changes until a second person approves it."
        backHref="/inventory/adjustments"
        backLabel="Adjustments"
      />
      <AdjustmentForm batches={options} />
    </div>
  );
}

export default function NewAdjustmentPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <NewAdjustmentContent />
    </Suspense>
  );
}
