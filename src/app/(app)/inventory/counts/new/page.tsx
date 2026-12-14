import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { StartCountForm, type CountLocationOption } from "./start-count-form";

async function NewCountContent() {
  await requirePagePermission("inventory:count");

  const [locations, batchCounts] = await Promise.all([
    prisma.stockLocation.findMany({
      where: { isActive: true },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: { id: true, name: true, type: true, isDefault: true },
    }),
    prisma.stockBatch.groupBy({
      by: ["locationId"],
      where: { status: "ACTIVE", availableQty: { gt: 0 } },
      _count: { _all: true },
    }),
  ]);

  const countByLocation = new Map(
    batchCounts.map((entry) => [entry.locationId, entry._count._all]),
  );

  const options: CountLocationOption[] = locations.map((location) => ({
    id: location.id,
    name: location.name,
    type: location.type,
    isDefault: location.isDefault,
    batchCount: countByLocation.get(location.id) ?? 0,
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="New stock count"
        description="Pick a location. The count sheet snapshots the batches on hand at that moment."
        backHref="/inventory/counts"
        backLabel="Stock counts"
      />
      <StartCountForm locations={options} />
    </div>
  );
}

export default function NewCountPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      }
    >
      <NewCountContent />
    </Suspense>
  );
}
