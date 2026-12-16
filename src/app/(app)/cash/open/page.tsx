import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { OpenCashSessionForm } from "./open-cash-form";

async function OpenCashContent() {
  await requirePagePermission("cash:manage");

  const registers = await prisma.cashRegister.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      locationId: true,
    },
  });

  const locations = await prisma.stockLocation.findMany({
    where: { id: { in: registers.map((register) => register.locationId).filter(Boolean) as string[] } },
    select: { id: true, name: true },
  });
  const locationNameById = new Map(locations.map((location) => [location.id, location.name]));

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <PageHeader
        title="Open cash session"
        description="Start a drawer session so cash takings, refunds and expenses can be reconciled at close."
        backHref="/cash"
        backLabel="Cash sessions"
      />
      <OpenCashSessionForm
        registers={registers.map((register) => ({
          id: register.id,
          name: register.name,
          locationName: register.locationId ? (locationNameById.get(register.locationId) ?? null) : null,
        }))}
      />
    </div>
  );
}

export default function OpenCashPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      }
    >
      <OpenCashContent />
    </Suspense>
  );
}
