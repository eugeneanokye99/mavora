"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, Shield, UserRound } from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/app/form-field";
import { SubmitButton } from "@/components/app/submit-button";
import { createStaffAction, updateStaffAction } from "./actions";

export type RoleOption = { id: string; name: string; description: string | null; isSystem: boolean };
export type StaffFormValues = {
  id: string;
  name: string;
  email: string;
  phone: string;
  staffNumber: string;
  jobTitle: string;
  isActive: boolean;
  roleIds: string[];
};

export function StaffForm({
  mode,
  roles,
  staff,
}: {
  mode: "create" | "edit";
  roles: RoleOption[];
  staff?: StaffFormValues;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    async (_previous, formData) =>
      mode === "create" ? createStaffAction(formData) : updateStaffAction(formData),
    initialActionState,
  );
  const values = (state.data ?? {}) as Record<string, string | string[]>;

  const val = (name: string, fallback = "") => {
    const v = values[name];
    return typeof v === "string" ? v : fallback;
  };
  const selectedRoleIds = Array.isArray(values.roleIds)
    ? (values.roleIds as string[])
    : typeof values.roleIds === "string"
      ? [values.roleIds]
      : staff?.roleIds ?? [];

  return (
    <form action={formAction} className="space-y-4">
      {!state.ok && state.message ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2.5 text-sm text-destructive" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{state.message}</p>
        </div>
      ) : null}

      {mode === "edit" && staff ? <input type="hidden" name="id" value={staff.id} /> : null}

      <Card>
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2 text-sm">
            <UserRound className="size-4 text-primary" aria-hidden />
            Staff details
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <FormGrid>
            <FormField label="Full name" htmlFor="name" required error={state.errors?.name?.[0]}>
              <Input id="name" name="name" required defaultValue={val("name", staff?.name ?? "")} placeholder="e.g. Ama Mensah" />
            </FormField>
            <FormField label="Email address" htmlFor="email" required error={state.errors?.email?.[0]}>
              <Input id="email" name="email" type="email" required defaultValue={val("email", staff?.email ?? "")} placeholder="name@mavora.test" />
            </FormField>
          </FormGrid>
          <FormGrid>
            <FormField label="Phone" htmlFor="phone" error={state.errors?.phone?.[0]}>
              <Input id="phone" name="phone" defaultValue={val("phone", staff?.phone ?? "")} placeholder="+233 ..." />
            </FormField>
            <FormField label="Staff number" htmlFor="staffNumber" error={state.errors?.staffNumber?.[0]}>
              <Input id="staffNumber" name="staffNumber" defaultValue={val("staffNumber", staff?.staffNumber ?? "")} placeholder="e.g. STF-001" />
            </FormField>
          </FormGrid>
          <FormGrid>
            <FormField label="Job title" htmlFor="jobTitle" error={state.errors?.jobTitle?.[0]}>
              <Input id="jobTitle" name="jobTitle" defaultValue={val("jobTitle", staff?.jobTitle ?? "")} placeholder="e.g. Pharmacist" />
            </FormField>
            {mode === "edit" ? (
              <FormField label="Account status" htmlFor="isActive">
                <label className="flex h-9 items-center gap-2 rounded-md border border-input px-3 text-sm">
                  <input
                    id="isActive"
                    name="isActive"
                    type="checkbox"
                    defaultChecked={values.isActive ? values.isActive === "true" || values.isActive === "on" : staff?.isActive ?? true}
                    value="true"
                    className="size-4 rounded border-input"
                  />
                  <span>Active (can sign in)</span>
                </label>
              </FormField>
            ) : (
              <FormField label="Initial password" htmlFor="password" required error={state.errors?.password?.[0]} hint="Minimum 10 characters. Share it securely with the staff member.">
                <Input id="password" name="password" type="password" required minLength={10} defaultValue={val("password", "")} />
              </FormField>
            )}
          </FormGrid>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Shield className="size-4 text-primary" aria-hidden />
            Roles & access
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-4 sm:p-5">
          {state.errors?.roleIds?.[0] ? <p className="text-xs text-destructive">{state.errors.roleIds[0]}</p> : null}
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {roles.map((role) => (
              <label key={role.id} className="flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-sm hover:bg-muted/30">
                <input
                  type="checkbox"
                  name="roleIds"
                  value={role.id}
                  defaultChecked={selectedRoleIds.includes(role.id)}
                  className="mt-0.5 size-4 rounded border-input"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">{role.name}</span>
                  {role.description ? <span className="block text-xs text-muted-foreground">{role.description}</span> : null}
                </span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Permissions come from assigned roles. Manage role permissions in Roles &amp; permissions.</p>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pendingLabel={mode === "create" ? "Creating account…" : "Saving changes…"}>
          {mode === "create" ? "Create staff account" : "Save changes"}
        </SubmitButton>
        <Button variant="outline" render={<Link href={mode === "edit" && staff ? `/staff/${staff.id}` : "/staff"} />}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
