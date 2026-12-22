import { Suspense } from "react";
import { notFound } from "next/navigation";
import { KeyRound, Shield, UserRound } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { FormField } from "@/components/app/form-field";
import { SubmitButton } from "@/components/app/submit-button";
import { StaffForm } from "../staff-form";
import { resetPasswordAction, setStaffActiveAction } from "../actions";

type SearchParams = Record<string, string | string[] | undefined>;
function first(value: string | string[] | undefined) { return Array.isArray(value) ? value[0] : value; }

async function StaffDetailContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const current = await requirePagePermission("user:read");
  const canManage = userCan(current, "user:manage");
  const { id } = await params;
  const sp = await searchParams;
  const created = first(sp.created) === "1";
  const updated = first(sp.updated) === "1";
  const password = first(sp.password) === "1";
  const statusChanged = first(sp.status) === "1";

  const [staff, roles] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        staffNumber: true,
        jobTitle: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        userRoles: { select: { roleId: true, role: { select: { id: true, name: true } } }, orderBy: { role: { name: "asc" } } },
        sessions: { orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true, ipAddress: true, userAgent: true } },
      },
    }),
    canManage
      ? prisma.role.findMany({ orderBy: [{ isSystem: "desc" }, { name: "asc" }], select: { id: true, name: true, description: true, isSystem: true } })
      : Promise.resolve([]),
  ]);

  if (!staff) notFound();

  const notices = [
    created ? "Staff account created." : null,
    updated ? "Staff account updated." : null,
    password ? "Password reset. Existing sessions were signed out." : null,
    statusChanged ? "Account status updated." : null,
  ].filter(Boolean);

  return (
    <div className="space-y-5">
      <PageHeader
        title={staff.name}
        description={staff.email}
        backHref="/staff"
        backLabel="Staff"
        actions={
          canManage ? (
            <ConfirmAction
              action={setStaffActiveAction}
              fields={{ userId: staff.id, isActive: staff.isActive ? "false" : "true" }}
              trigger={staff.isActive ? "Deactivate account" : "Activate account"}
              triggerVariant={staff.isActive ? "destructive" : "default"}
              triggerSize="sm"
              title={staff.isActive ? "Deactivate this staff account?" : "Activate this staff account?"}
              description={staff.isActive ? "The user will no longer be able to sign in. Existing sessions will be revoked." : "The user will be able to sign in again."}
              confirmLabel={staff.isActive ? "Deactivate" : "Activate"}
              destructive={staff.isActive}
            />
          ) : undefined
        }
      />

      {notices.map((msg) => (
        <div key={msg} className="rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">{msg}</div>
      ))}

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          {canManage ? (
            <StaffForm
              mode="edit"
              roles={roles}
              staff={{
                id: staff.id,
                name: staff.name,
                email: staff.email,
                phone: staff.phone ?? "",
                staffNumber: staff.staffNumber ?? "",
                jobTitle: staff.jobTitle ?? "",
                isActive: staff.isActive,
                roleIds: staff.userRoles.map((r) => r.roleId),
              }}
            />
          ) : (
            <Card>
              <CardHeader className="border-b"><CardTitle className="text-sm flex items-center gap-2"><UserRound className="size-4 text-primary" />Staff details</CardTitle></CardHeader>
              <CardContent className="grid gap-3 p-4 sm:grid-cols-2 text-sm">
                <div><p className="text-xs text-muted-foreground">Name</p><p className="font-medium">{staff.name}</p></div>
                <div><p className="text-xs text-muted-foreground">Email</p><p className="font-medium">{staff.email}</p></div>
                <div><p className="text-xs text-muted-foreground">Phone</p><p className="font-medium">{staff.phone || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Job title</p><p className="font-medium">{staff.jobTitle || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Staff number</p><p className="font-medium">{staff.staffNumber || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Status</p><StatusBadge status={staff.isActive ? "ACTIVE" : "INACTIVE"} /></div>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="border-b"><CardTitle className="text-sm flex items-center gap-2"><Shield className="size-4 text-primary" />Access summary</CardTitle></CardHeader>
            <CardContent className="space-y-3 p-4 text-sm">
              <div><p className="text-xs text-muted-foreground">Status</p><div className="mt-1"><StatusBadge status={staff.isActive ? "ACTIVE" : "INACTIVE"} /></div></div>
              <div><p className="text-xs text-muted-foreground">Roles</p><p className="font-medium">{staff.userRoles.map((r) => r.role.name).join(", ") || "No roles assigned"}</p></div>
              <div><p className="text-xs text-muted-foreground">Last login</p><p className="font-medium">{staff.lastLoginAt ? formatDateTime(staff.lastLoginAt) : "Never"}</p></div>
              <div><p className="text-xs text-muted-foreground">Created</p><p className="font-medium">{formatDateTime(staff.createdAt)}</p></div>
              <div><p className="text-xs text-muted-foreground">Last updated</p><p className="font-medium">{formatDateTime(staff.updatedAt)}</p></div>
              {staff.sessions[0] ? (
                <div><p className="text-xs text-muted-foreground">Last session</p><p className="font-medium">{formatDateTime(staff.sessions[0].updatedAt)}</p><p className="text-xs text-muted-foreground">{staff.sessions[0].ipAddress || "IP unknown"}</p></div>
              ) : null}
            </CardContent>
          </Card>

          {canManage ? (
            <Card>
              <CardHeader className="border-b"><CardTitle className="text-sm flex items-center gap-2"><KeyRound className="size-4 text-primary" />Reset password</CardTitle></CardHeader>
              <CardContent className="p-4">
                <form action={resetPasswordAction} className="space-y-3">
                  <input type="hidden" name="userId" value={staff.id} />
                  <FormField label="New password" htmlFor="password" required hint="Minimum 10 characters. This will sign the user out of existing sessions.">
                    <Input id="password" name="password" type="password" minLength={10} required />
                  </FormField>
                  <SubmitButton pendingLabel="Resetting password…" variant="outline">Reset password</SubmitButton>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function StaffDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <StaffDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
