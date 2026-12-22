import { Suspense } from "react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { StaffForm } from "../staff-form";

async function NewStaffContent() {
  await requirePagePermission("user:manage");
  const roles = await prisma.role.findMany({
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
    select: { id: true, name: true, description: true, isSystem: true },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="New staff account"
        description="Create a staff login. There is no public sign-up."
        backHref="/staff"
        backLabel="Staff"
      />
      <StaffForm mode="create" roles={roles} />
    </div>
  );
}

export default function NewStaffPage() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <NewStaffContent />
    </Suspense>
  );
}
