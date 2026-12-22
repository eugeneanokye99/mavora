import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { PERMISSIONS } from "@/lib/permissions";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/app/form-field";
import { SubmitButton } from "@/components/app/submit-button";
import { Skeleton } from "@/components/ui/skeleton";
import { createRoleAction, updateRoleAction } from "./actions";

type SearchParams = Record<string, string | string[] | undefined>;
function first(value: string | string[] | undefined) { return Array.isArray(value) ? value[0] : value; }

async function RolesContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("role:manage");
  const canManage = userCan(user, "role:manage");
  const sp = await searchParams;
  const created = first(sp.created);
  const saved = first(sp.saved) === "1";

  const roles = await prisma.role.findMany({
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
    include: {
      permissions: { select: { permission: { select: { key: true } } } },
      _count: { select: { users: true } },
    },
  });

  const permissionGroups = Array.from(
    PERMISSIONS.reduce((map, permission) => {
      const list = map.get(permission.group) ?? [];
      list.push(permission);
      map.set(permission.group, list);
      return map;
    }, new Map<string, { key: string; name: string; group: string }[]>()),
    ([name, permissions]) => ({ name, permissions }),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Roles & permissions"
        description="Control what each role can see and do. Changes apply to staff accounts assigned to the role."
      />

      {created ? <div className="rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">Role “{created}” created.</div> : null}
      {saved ? <div className="rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">Role permissions saved.</div> : null}

      {canManage ? (
        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm flex items-center gap-2"><ShieldCheck className="size-4 text-primary" />Create role</CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <form action={createRoleAction} className="space-y-4">
              <FormGrid>
                <FormField label="Role name" htmlFor="name" required>
                  <Input id="name" name="name" required placeholder="e.g. Store supervisor" />
                </FormField>
                <FormField label="Description" htmlFor="description">
                  <Input id="description" name="description" placeholder="What this role is for" />
                </FormField>
              </FormGrid>
              <details className="rounded-lg border border-border">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Select permissions</summary>
                <div className="space-y-4 border-t border-border p-3">
                  {permissionGroups.map((group) => (
                    <div key={group.name} className="space-y-2">
                      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.name}</p>
                      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {group.permissions.map((perm) => (
                          <label key={perm.key} className="flex items-start gap-2 text-sm">
                            <input type="checkbox" name="permissionKeys" value={perm.key} className="mt-0.5 size-4 rounded border-input" />
                            <span><span className="block">{perm.name}</span><span className="block text-[11px] text-muted-foreground">{perm.key}</span></span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
              <SubmitButton pendingLabel="Creating role…">Create role</SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-4">
        {roles.map((role) => {
          const selected = new Set(role.permissions.map((p) => p.permission.key));
          return (
            <Card key={role.id}>
              <CardHeader className="border-b">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm">{role.name}</CardTitle>
                    <p className="mt-1 text-xs text-muted-foreground">{role.description || "No description."}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {role.isSystem ? <StatusBadge status="ACTIVE" label="System role" /> : <StatusBadge status="DRAFT" label="Custom role" />}
                    <span className="text-xs text-muted-foreground">{role._count.users} staff</span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4 sm:p-5">
                <form action={updateRoleAction} className="space-y-4">
                  <input type="hidden" name="id" value={role.id} />
                  <FormGrid>
                    <FormField label="Role name" htmlFor={`name-${role.id}`} required>
                      <Input id={`name-${role.id}`} name="name" defaultValue={role.name} required />
                    </FormField>
                    <FormField label="Description" htmlFor={`desc-${role.id}`}>
                      <Input id={`desc-${role.id}`} name="description" defaultValue={role.description ?? ""} />
                    </FormField>
                  </FormGrid>
                  <details className="rounded-lg border border-border">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Permissions ({selected.size})</summary>
                    <div className="space-y-4 border-t border-border p-3">
                      {permissionGroups.map((group) => (
                        <div key={group.name} className="space-y-2">
                          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.name}</p>
                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {group.permissions.map((perm) => (
                              <label key={perm.key} className="flex items-start gap-2 text-sm">
                                <input type="checkbox" name="permissionKeys" value={perm.key} defaultChecked={selected.has(perm.key)} className="mt-0.5 size-4 rounded border-input" />
                                <span><span className="block">{perm.name}</span><span className="block text-[11px] text-muted-foreground">{perm.key}</span></span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                  <div className="flex items-center gap-2">
                    <SubmitButton pendingLabel="Saving…" variant="outline">Save role</SubmitButton>
                    {role.isSystem ? <span className="text-xs text-muted-foreground">System role key is kept stable; permissions can be adjusted.</span> : null}
                  </div>
                </form>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export default function RolesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-96 w-full rounded-xl" /></div>}>
      <RolesContent searchParams={searchParams} />
    </Suspense>
  );
}
