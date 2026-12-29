/**
 * Production RBAC helpers: scope keys, clone roles, seed org/school matrices.
 */
import type { Prisma, PrismaClient } from "../generated/prisma";
import type { AuthUser } from "../types/express";

type Tx = Prisma.TransactionClient | PrismaClient;

export type AccessLevel = "PLATFORM" | "ORGANIZATION" | "SCHOOL" | "SESSION";

export const systemScopeKey = (roleCode: string) => `system:${roleCode}`;
export const orgScopeKey = (orgId: number, roleCode: string) => `org:${orgId}:${roleCode}`;
export const schoolScopeKey = (schoolId: number, roleCode: string) =>
  `school:${schoolId}:${roleCode}`;

export const ORG_ROLE_CODES = ["ORG_OWNER", "ORG_ADMIN", "ORG_STAFF"] as const;

export const SCHOOL_DEFAULT_ROLE_CODES = [
  "SCHOOL_ADMIN",
  "ACADEMIC_COORDINATOR",
  "TEACHER",
  "ACCOUNTANT",
  "HR_MANAGER",
  "RECEPTIONIST",
  "LIBRARIAN",
  "STAFF",
  "STUDENT",
  "PARENT",
] as const;

/**
 * Added after the first release. A database whose seed is older has no template for
 * these; creating an organization or school must still work there, just without them.
 */
const LATER_ROLE_CODES: readonly string[] = ["HR_MANAGER", "RECEPTIONIST", "LIBRARIAN"];

/** Org roles staff managers may assign (never ORG_OWNER). */
export const ASSIGNABLE_ORG_STAFF_ROLE_CODES = ["ORG_ADMIN", "ORG_STAFF"] as const;

/** School staff roles that do not require an existing school admin. */
export const ASSIGNABLE_SCHOOL_STAFF_ROLE_CODES = [
  "ACADEMIC_COORDINATOR",
  "TEACHER",
  "ACCOUNTANT",
  "HR_MANAGER",
  "RECEPTIONIST",
  "LIBRARIAN",
  "STAFF",
] as const;

export const PRIVILEGED_ROLE_CODES = ["SUPER_ADMIN", "ORG_OWNER"] as const;

/**
 * Roles whose holders are subjects of the school's records rather than operators of
 * them. Accounts carrying one of these may only ever reach their own rows, no matter
 * what a tenant has configured in the RBAC matrix.
 */
export const PORTAL_ROLE_CODES = ["STUDENT", "PARENT"] as const;

/** True when the caller signs in as a student or guardian rather than as staff. */
export function isPortalActor(user: AuthUser): boolean {
  if (user.isSuperAdmin) return false;
  return user.roleCodes.some((code) =>
    (PORTAL_ROLE_CODES as readonly string[]).includes(code),
  );
}

export function canAssignSchoolAdmin(user: AuthUser) {
  return (
    user.isSuperAdmin ||
    user.roleCodes.includes("ORG_OWNER") ||
    user.roleCodes.includes("SCHOOL_ADMIN")
  );
}

export async function getSystemTemplate(tx: Tx, roleCode: string) {
  return tx.role.findUnique({
    where: { scopeKey: systemScopeKey(roleCode) },
    include: { rolePermissions: true },
  });
}

async function copyPermissions(
  tx: Tx,
  sourceRoleId: number,
  targetRoleId: number,
) {
  const links = await tx.rolePermission.findMany({
    where: { roleId: sourceRoleId },
  });
  if (!links.length) return;
  await tx.rolePermission.createMany({
    data: links.map((l) => ({
      roleId: targetRoleId,
      permissionId: l.permissionId,
    })),
    skipDuplicates: true,
  });
}

/**
 * Clone a system template (or source role) into a new scoped role, copying permission links.
 */
export async function cloneRole(
  tx: Tx,
  opts: {
    sourceRoleId: number;
    roleCode: string;
    roleName: string;
    scopeKey: string;
    organizationId?: number | null;
    schoolId?: number | null;
    appliesToSchoolDefaults?: boolean;
    sourceTemplateCode?: string;
    /** Pre-fetched permission ids for source role (avoids extra queries in long transactions). */
    permissionIds?: number[];
  },
) {
  const existing = await tx.role.findUnique({ where: { scopeKey: opts.scopeKey } });
  if (existing) {
    return existing;
  }

  const role = await tx.role.create({
    data: {
      roleCode: opts.roleCode,
      roleName: opts.roleName,
      scopeKey: opts.scopeKey,
      organizationId: opts.organizationId ?? null,
      schoolId: opts.schoolId ?? null,
      isSystem: false,
      isDefault: true,
      appliesToSchoolDefaults: opts.appliesToSchoolDefaults ?? false,
      sourceTemplateCode: opts.sourceTemplateCode ?? opts.roleCode,
    },
  });

  if (opts.permissionIds?.length) {
    await tx.rolePermission.createMany({
      data: opts.permissionIds.map((permissionId) => ({
        roleId: role.id,
        permissionId,
      })),
      skipDuplicates: true,
    });
  } else {
    await copyPermissions(tx, opts.sourceRoleId, role.id);
  }

  return role;
}

/**
 * Seed org-level roles + school-default templates for a new organization.
 * Batches template + existing-role reads to stay within Neon transaction limits.
 */
export async function seedOrganizationRoles(tx: Tx, organizationId: number) {
  const orgCodes = [...ORG_ROLE_CODES];
  const schoolDefaultCodes = [...SCHOOL_DEFAULT_ROLE_CODES];
  const allCodes = [...new Set([...orgCodes, ...schoolDefaultCodes])];

  const templates = await tx.role.findMany({
    where: {
      isSystem: true,
      scopeKey: { in: allCodes.map((code) => systemScopeKey(code)) },
    },
    include: { rolePermissions: true },
  });
  const templateByCode = new Map(templates.map((t) => [t.roleCode, t]));

  for (const code of allCodes) {
    if (!templateByCode.has(code) && !LATER_ROLE_CODES.includes(code)) {
      throw new Error(`System template missing: ${code}`);
    }
  }

  const existingScoped = await tx.role.findMany({
    where: {
      organizationId,
      schoolId: null,
      scopeKey: {
        in: allCodes.map((code) => orgScopeKey(organizationId, code)),
      },
    },
  });
  const existingByScopeKey = new Map(existingScoped.map((r) => [r.scopeKey, r]));

  const results: Record<string, { id: number }> = {};
  const permissionRows: { roleId: number; permissionId: number }[] = [];

  const ensureRole = async (
    code: string,
    appliesToSchoolDefaults: boolean,
  ) => {
    const scopeKey = orgScopeKey(organizationId, code);
    const existing = existingByScopeKey.get(scopeKey);
    if (existing) {
      return existing;
    }

    const template = templateByCode.get(code)!;
    const role = await tx.role.create({
      data: {
        roleCode: code,
        roleName: template.roleName,
        scopeKey,
        organizationId,
        schoolId: null,
        isSystem: false,
        isDefault: true,
        appliesToSchoolDefaults,
        sourceTemplateCode: code,
      },
    });

    for (const link of template.rolePermissions) {
      permissionRows.push({
        roleId: role.id,
        permissionId: link.permissionId,
      });
    }

    existingByScopeKey.set(scopeKey, role);
    return role;
  };

  for (const code of orgCodes) {
    const role = await ensureRole(code, false);
    results[code] = role;
  }

  for (const code of schoolDefaultCodes) {
    if (!templateByCode.has(code)) continue;
    await ensureRole(code, true);
  }

  if (permissionRows.length > 0) {
    await tx.rolePermission.createMany({
      data: permissionRows,
      skipDuplicates: true,
    });
  }

  return results;
}

/** On school create: clone org defaults (or system templates) into school-scoped roles. */
export async function seedSchoolRoles(
  tx: Tx,
  organizationId: number,
  schoolId: number,
) {
  const codes = [...SCHOOL_DEFAULT_ROLE_CODES];

  const orgDefaults = await tx.role.findMany({
    where: {
      organizationId,
      schoolId: null,
      roleCode: { in: codes },
      appliesToSchoolDefaults: true,
      isSystem: false,
    },
    include: { rolePermissions: true },
  });
  const orgByCode = new Map(orgDefaults.map((r) => [r.roleCode, r]));

  const missing = codes.filter((c) => !orgByCode.has(c));
  const templates =
    missing.length > 0
      ? await tx.role.findMany({
          where: {
            isSystem: true,
            scopeKey: { in: missing.map((code) => systemScopeKey(code)) },
          },
          include: { rolePermissions: true },
        })
      : [];
  const templateByCode = new Map(templates.map((t) => [t.roleCode, t]));

  const existingSchoolRoles = await tx.role.findMany({
    where: {
      schoolId,
      scopeKey: { in: codes.map((code) => schoolScopeKey(schoolId, code)) },
    },
  });
  const existingByScope = new Map(existingSchoolRoles.map((r) => [r.scopeKey, r]));

  const permissionRows: { roleId: number; permissionId: number }[] = [];

  for (const code of codes) {
    const scopeKey = schoolScopeKey(schoolId, code);
    if (existingByScope.has(scopeKey)) continue;

    const source = orgByCode.get(code) ?? templateByCode.get(code);
    if (!source) {
      if (LATER_ROLE_CODES.includes(code)) continue;
      throw new Error(`No source role for school default: ${code}`);
    }

    const role = await tx.role.create({
      data: {
        roleCode: code,
        roleName: source.roleName,
        scopeKey,
        organizationId,
        schoolId,
        isSystem: false,
        isDefault: true,
        appliesToSchoolDefaults: false,
        sourceTemplateCode: code,
      },
    });

    for (const link of source.rolePermissions) {
      permissionRows.push({
        roleId: role.id,
        permissionId: link.permissionId,
      });
    }
  }

  if (permissionRows.length > 0) {
    await tx.rolePermission.createMany({
      data: permissionRows,
      skipDuplicates: true,
    });
  }
}

export async function findAssignableRole(
  tx: Tx,
  opts: {
    organizationId: number;
    schoolId?: number | null;
    roleCode: string;
  },
) {
  if (opts.schoolId) {
    return tx.role.findUnique({
      where: { scopeKey: schoolScopeKey(opts.schoolId, opts.roleCode) },
    });
  }
  return tx.role.findUnique({
    where: { scopeKey: orgScopeKey(opts.organizationId, opts.roleCode) },
  });
}

export function resolveAccessLevel(input: {
  roleCodes: string[];
  schoolId: number | null;
  academicYearId?: number | null;
}): AccessLevel {
  if (input.roleCodes.includes("SUPER_ADMIN")) return "PLATFORM";
  if (input.academicYearId) return "SESSION";
  if (input.schoolId) return "SCHOOL";
  return "ORGANIZATION";
}
