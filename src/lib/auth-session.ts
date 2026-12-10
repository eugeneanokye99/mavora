import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { PermissionKey } from "@/lib/permissions";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  jobTitle: string | null;
  staffNumber: string | null;
  roles: { key: string; name: string }[];
  permissions: PermissionKey[];
};

export class ForbiddenError extends Error {
  constructor(permission?: string) {
    super(
      permission
        ? `You do not have the "${permission}" permission.`
        : "You do not have permission to perform this action.",
    );
    this.name = "ForbiddenError";
  }
}

/**
 * Resolves the signed-in staff member with their roles and flattened
 * permissions. Memoised per request so a page, its layout and its components
 * share a single database round-trip.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    return null;
  }

  const profile = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      phone: true,
      jobTitle: true,
      staffNumber: true,
      isActive: true,
      userRoles: {
        select: {
          role: {
            select: {
              key: true,
              name: true,
              permissions: { select: { permission: { select: { key: true } } } },
            },
          },
        },
      },
    },
  });

  if (!profile || !profile.isActive) {
    return null;
  }

  const permissions = new Set<string>();
  const roles = profile.userRoles.map(({ role }) => {
    for (const entry of role.permissions) {
      permissions.add(entry.permission.key);
    }
    return { key: role.key, name: role.name };
  });

  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    image: profile.image,
    phone: profile.phone,
    jobTitle: profile.jobTitle,
    staffNumber: profile.staffNumber,
    roles,
    permissions: [...permissions] as PermissionKey[],
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return user;
}

export function userCan(user: CurrentUser | null, permission: PermissionKey): boolean {
  return Boolean(user?.permissions.includes(permission));
}

export async function requirePermission(permission: PermissionKey): Promise<CurrentUser> {
  const user = await requireUser();

  if (!userCan(user, permission)) {
    throw new ForbiddenError(permission);
  }

  return user;
}

/**
 * Page variant: renders the 403 UI instead of throwing a plain error.
 * Server Actions use `requirePermission` so the caller gets a readable message.
 */
export async function requirePagePermission(permission: PermissionKey): Promise<CurrentUser> {
  const user = await requireUser();

  if (!userCan(user, permission)) {
    forbidden();
  }

  return user;
}
