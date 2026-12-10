import { Suspense } from "react";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth-session";
import { navigationFor } from "@/lib/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Skeleton } from "@/components/ui/skeleton";

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <AppShell
      user={{
        name: user.name,
        email: user.email,
        roles: user.roles,
        permissions: user.permissions,
      }}
      navigation={navigationFor(user.permissions)}
      pharmacyName="Mavora Pharmacy"
    >
      {children}
    </AppShell>
  );
}

function ShellSkeleton() {
  return (
    <div className="min-h-svh bg-muted/25">
      <div className="fixed inset-y-0 left-0 hidden w-64 border-r border-border bg-sidebar p-4 lg:block">
        <Skeleton className="h-9 w-32" />
        <div className="mt-8 space-y-2">
          {Array.from({ length: 10 }).map((_, index) => (
            <Skeleton key={index} className="h-8 w-full" />
          ))}
        </div>
      </div>
      <div className="lg:pl-64">
        <div className="flex h-14 items-center border-b border-border bg-background px-4">
          <Skeleton className="h-6 w-24 lg:w-40" />
        </div>
        <div className="mx-auto w-full max-w-[1400px] space-y-4 p-4 sm:p-5">
          <Skeleton className="h-8 w-52" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
