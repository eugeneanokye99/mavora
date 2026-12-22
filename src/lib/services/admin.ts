import "server-only";

import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";

import { prisma } from "@/lib/prisma";
import { ActionError } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth-session";
import { SETTINGS_DEFAULTS, type PasswordResetInput, type RoleInput, type RoleUpdateInput, type SettingsInput, type StaffInput, type StaffUpdateInput } from "@/lib/validation/admin";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002";
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export async function createStaff(input: StaffInput, actor: CurrentUser) {
  const roles = await prisma.role.findMany({ where: { id: { in: input.roleIds } }, select: { id: true, name: true } });
  if (roles.length !== input.roleIds.length) throw new ActionError("One or more selected roles no longer exist.");

  const userId = `usr_${randomBytes(12).toString("hex")}`;
  const accountId = `acc_${randomBytes(12).toString("hex")}`;
  const passwordHash = await hashPassword(input.password);

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          id: userId,
          name: input.name,
          email: input.email,
          emailVerified: true,
          phone: input.phone ?? null,
          staffNumber: input.staffNumber ?? null,
          jobTitle: input.jobTitle ?? null,
          isActive: input.isActive ?? true,
        },
        select: { id: true, name: true, email: true },
      });

      await tx.account.create({
        data: {
          id: accountId,
          accountId: user.id,
          providerId: "credential",
          userId: user.id,
          password: passwordHash,
        },
      });

      await tx.userRole.createMany({
        data: input.roleIds.map((roleId) => ({ userId: user.id, roleId })),
      });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "staff.created",
        entityType: "User",
        entityId: user.id,
        summary: `Created staff account for ${user.name} (${user.email}).`,
        changes: { roles: roles.map((r) => r.name), isActive: input.isActive ?? true },
      });

      return user;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ActionError("A staff account with that email or staff number already exists.");
    }
    throw error;
  }
}

export async function updateStaff(input: StaffUpdateInput, actor: CurrentUser) {
  const existing = await prisma.user.findUnique({
    where: { id: input.id },
    select: { id: true, name: true, email: true, isActive: true, userRoles: { select: { roleId: true } } },
  });
  if (!existing) throw new ActionError("That staff account no longer exists.");

  const roles = await prisma.role.findMany({ where: { id: { in: input.roleIds } }, select: { id: true, name: true } });
  if (roles.length !== input.roleIds.length) throw new ActionError("One or more selected roles no longer exist.");

  // Prevent locking yourself out by deactivating your own account.
  if (existing.id === actor.id && !input.isActive) {
    throw new ActionError("You cannot deactivate your own account.");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: input.id },
        data: {
          name: input.name,
          email: input.email,
          phone: input.phone ?? null,
          staffNumber: input.staffNumber ?? null,
          jobTitle: input.jobTitle ?? null,
          isActive: input.isActive ?? true,
        },
        select: { id: true, name: true, email: true },
      });

      await tx.userRole.deleteMany({ where: { userId: input.id } });
      await tx.userRole.createMany({ data: input.roleIds.map((roleId) => ({ userId: input.id, roleId })) });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "staff.updated",
        entityType: "User",
        entityId: user.id,
        summary: `Updated staff account for ${user.name} (${user.email}).`,
        changes: {
          name: { from: existing.name, to: user.name },
          email: { from: existing.email, to: user.email },
          isActive: { from: existing.isActive, to: input.isActive ?? true },
          roles: roles.map((r) => r.name),
        },
      });

      return user;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ActionError("A staff account with that email or staff number already exists.");
    }
    throw error;
  }
}

export async function resetStaffPassword(input: PasswordResetInput, actor: CurrentUser) {
  const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true, name: true, email: true } });
  if (!user) throw new ActionError("That staff account no longer exists.");

  const passwordHash = await hashPassword(input.password);

  return prisma.$transaction(async (tx) => {
    const account = await tx.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { id: true } });
    if (account) {
      await tx.account.update({ where: { id: account.id }, data: { password: passwordHash } });
    } else {
      await tx.account.create({
        data: {
          id: `acc_${randomBytes(12).toString("hex")}`,
          accountId: user.id,
          providerId: "credential",
          userId: user.id,
          password: passwordHash,
        },
      });
    }

    // Revoke existing sessions so the old password cannot keep working.
    await tx.session.deleteMany({ where: { userId: user.id } });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "staff.password_reset",
      entityType: "User",
      entityId: user.id,
      summary: `Reset password for ${user.name} (${user.email}).`,
    });

    return user;
  });
}

export async function setStaffActive(userId: string, isActive: boolean, actor: CurrentUser) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, isActive: true } });
  if (!user) throw new ActionError("That staff account no longer exists.");
  if (user.id === actor.id && !isActive) throw new ActionError("You cannot deactivate your own account.");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({ where: { id: userId }, data: { isActive }, select: { id: true, name: true, email: true, isActive: true } });
    if (!isActive) {
      await tx.session.deleteMany({ where: { userId } });
    }
    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: isActive ? "staff.activated" : "staff.deactivated",
      entityType: "User",
      entityId: userId,
      summary: `${isActive ? "Activated" : "Deactivated"} staff account for ${updated.name} (${updated.email}).`,
      changes: { isActive: { from: user.isActive, to: isActive } },
    });
    return updated;
  });
}

export async function createRole(input: RoleInput, actor: CurrentUser) {
  const key = slugify(input.name);
  if (!key) throw new ActionError("Enter a valid role name.");

  const permissions = await prisma.permission.findMany({ where: { key: { in: input.permissionKeys } }, select: { id: true, key: true } });
  const validKeys = new Set(permissions.map((p) => p.key));
  const filtered = input.permissionKeys.filter((k) => validKeys.has(k));

  try {
    return await prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          key,
          name: input.name.trim(),
          description: input.description ?? null,
          isSystem: false,
          permissions: { create: permissions.map((p) => ({ permissionId: p.id })) },
        },
        select: { id: true, key: true, name: true },
      });

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "role.created",
        entityType: "Role",
        entityId: role.id,
        summary: `Created role ${role.name}.`,
        changes: { permissions: filtered },
      });

      return role;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ActionError("A role with that name already exists.");
    throw error;
  }
}

export async function updateRole(input: RoleUpdateInput, actor: CurrentUser) {
  const role = await prisma.role.findUnique({ where: { id: input.id }, include: { permissions: { include: { permission: { select: { key: true } } } } } });
  if (!role) throw new ActionError("That role no longer exists.");

  const permissions = await prisma.permission.findMany({ where: { key: { in: input.permissionKeys } }, select: { id: true, key: true } });
  const validKeys = new Set(permissions.map((p) => p.key));
  const filtered = input.permissionKeys.filter((k) => validKeys.has(k));

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.role.update({
        where: { id: role.id },
        data: {
          name: input.name.trim(),
          description: input.description ?? null,
          // keep system role key stable
          ...(role.isSystem ? {} : { key: slugify(input.name) || role.key }),
        },
        select: { id: true, name: true, key: true, isSystem: true },
      });

      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({ data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })) });
      }

      await writeAudit(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: "role.updated",
        entityType: "Role",
        entityId: role.id,
        summary: `Updated role ${updated.name}.`,
        changes: {
          before: role.permissions.map((p) => p.permission.key).sort(),
          after: filtered.slice().sort(),
        },
      });

      return updated;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ActionError("A role with that name already exists.");
    }
    throw error;
  }
}

export async function getSettings(): Promise<SettingsInput> {
  const row = await prisma.setting.findUnique({ where: { key: "pharmacy" } });
  const value = (row?.value ?? {}) as Partial<SettingsInput>;
  return { ...SETTINGS_DEFAULTS, ...value };
}

export async function updateSettings(input: SettingsInput, actor: CurrentUser) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.setting.findUnique({ where: { key: "pharmacy" } });
    await tx.setting.upsert({
      where: { key: "pharmacy" },
      update: { value: input, group: "general" },
      create: { key: "pharmacy", value: input, group: "general" },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      actorName: actor.name,
      action: "settings.updated",
      entityType: "Setting",
      entityId: "pharmacy",
      summary: "Updated pharmacy settings.",
      changes: { before: (existing?.value ?? null) as never, after: input as never },
    });

    return input;
  });
}
