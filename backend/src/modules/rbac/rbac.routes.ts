import { z } from "zod";
import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requireAnyPermission,
  requirePermission,
  sendSuccess,
  AppError,
  getUserOrgId,
  writeAuditLog,
} from "../../common";
import type { PermissionScopeLevel } from "../../generated/prisma";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import {
  ASSIGNABLE_ORG_STAFF_ROLE_CODES,
  ASSIGNABLE_SCHOOL_STAFF_ROLE_CODES,
  PRIVILEGED_ROLE_CODES,
  canAssignSchoolAdmin,
  findAssignableRole,
} from "../../common/rbac";

function roleWithPermissionsInclude() {
  return {
    rolePermissions: {
      include: {
        permission: true,
      },
    },
  } as const;
}

/**
 * A school's role may only hold school permissions, and an organization's role never the
 * platform's. Otherwise whoever edits a school role could give themselves the organization.
 */
async function permissionsForLevel(codes: string[], levels: PermissionScopeLevel[]) {
  const wanted = [...new Set(codes)];
  const perms = await prisma.permission.findMany({
    where: { permissionCode: { in: wanted }, scopeLevel: { in: levels }, isActive: true, isDeleted: false },
  });
  if (perms.length !== wanted.length) throw new AppError("Some of these permissions cannot be given to this role", 400);
  return perms;
}

class RbacController {
  listPermissions = async (_req: Request, res: Response) => {
    const data = await prisma.permission.findMany({
      where: { isActive: true, isDeleted: false },
      orderBy: [{ module: "asc" }, { permissionCode: "asc" }],
    });
    return sendSuccess(res, data, "Permission catalog");
  };

  listTemplates = async (_req: Request, res: Response) => {
    const data = await prisma.role.findMany({
      where: { isSystem: true },
      include: roleWithPermissionsInclude(),
      orderBy: { roleName: "asc" },
    });
    return sendSuccess(res, data, "System role templates");
  };

  listOrgRoles = async (req: Request, res: Response) => {
    const orgId = getUserOrgId(req.user!);
    const data = await prisma.role.findMany({
      where: {
        organizationId: orgId,
        schoolId: null,
        isSystem: false,
      },
      include: roleWithPermissionsInclude(),
      orderBy: [{ appliesToSchoolDefaults: "asc" }, { roleName: "asc" }],
    });
    return sendSuccess(res, data, "Organization roles");
  };

  setOrgRolePermissions = async (req: Request, res: Response) => {
    const orgId = getUserOrgId(req.user!);
    const roleId = Number(req.params.roleId);
    const body = z.object({ permissionCodes: z.array(z.string()) }).parse(req.body);

    const role = await prisma.role.findFirst({
      where: {
        id: roleId,
        organizationId: orgId,
        schoolId: null,
        isSystem: false,
      },
    });
    if (!role) throw new AppError("Org role not found", 404);
    if (role.roleCode === "ORG_OWNER" && body.permissionCodes.length === 0) {
      throw new AppError("ORG_OWNER cannot have empty permissions", 400);
    }

    const perms = await permissionsForLevel(body.permissionCodes, ["SCHOOL", "ORGANIZATION"]);

    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (perms.length) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId, permissionId: p.id })),
        });
      }
    });

    await writeAuditLog({
      action: "ORG_ROLE_PERMISSIONS_UPDATED",
      entityType: "Role",
      entityId: roleId,
      userId: req.user!.id,
      organizationId: orgId,
      metadata: { roleCode: role.roleCode, count: perms.length },
    });

    const updated = await prisma.role.findUnique({
      where: { id: roleId },
      include: roleWithPermissionsInclude(),
    });
    return sendSuccess(res, updated, "Org role permissions updated");
  };

  listSchoolRoles = async (req: Request, res: Response) => {
    const schoolId = Number(req.params.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.role.findMany({
      where: { schoolId, isSystem: false },
      include: roleWithPermissionsInclude(),
      orderBy: { roleName: "asc" },
    });
    return sendSuccess(res, data, "School roles");
  };

  setSchoolRolePermissions = async (req: Request, res: Response) => {
    const schoolId = Number(req.params.schoolId);
    const roleId = Number(req.params.roleId);
    const school = await assertSchoolAccess(req.user!, schoolId);
    const body = z.object({ permissionCodes: z.array(z.string()) }).parse(req.body);

    const role = await prisma.role.findFirst({
      where: { id: roleId, schoolId, isSystem: false },
    });
    if (!role) throw new AppError("School role not found", 404);

    const perms = await permissionsForLevel(body.permissionCodes, ["SCHOOL"]);

    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (perms.length) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId, permissionId: p.id })),
        });
      }
    });

    await writeAuditLog({
      action: "SCHOOL_ROLE_PERMISSIONS_UPDATED",
      entityType: "Role",
      entityId: roleId,
      userId: req.user!.id,
      organizationId: school.organizationId,
      metadata: { schoolId, roleCode: role.roleCode, count: perms.length },
    });

    const updated = await prisma.role.findUnique({
      where: { id: roleId },
      include: roleWithPermissionsInclude(),
    });
    return sendSuccess(res, updated, "School role permissions updated");
  };

  assignableRoles = async (req: Request, res: Response) => {
    const orgId = getUserOrgId(req.user!);
    const schoolId = req.query.schoolId ? Number(req.query.schoolId) : null;

    if (schoolId) {
      await assertSchoolAccess(req.user!, schoolId);
      const schoolCodes: string[] = [...ASSIGNABLE_SCHOOL_STAFF_ROLE_CODES];
      if (canAssignSchoolAdmin(req.user!)) {
        schoolCodes.push("SCHOOL_ADMIN");
      }
      const data = await prisma.role.findMany({
        where: { schoolId, isSystem: false, roleCode: { in: schoolCodes } },
        orderBy: { roleName: "asc" },
      });
      return sendSuccess(res, data, "Assignable school roles");
    }

    const data = await prisma.role.findMany({
      where: {
        organizationId: orgId,
        schoolId: null,
        isSystem: false,
        appliesToSchoolDefaults: false,
        roleCode: { in: [...ASSIGNABLE_ORG_STAFF_ROLE_CODES] },
      },
      orderBy: { roleName: "asc" },
    });
    return sendSuccess(res, data, "Assignable org roles");
  };

  assignUserRole = async (req: Request, res: Response) => {
    const orgId = getUserOrgId(req.user!);
    const actor = req.user!;
    const userId = Number(req.params.userId);
    const body = z
      .object({
        roleCode: z.string().min(1),
        schoolId: z.number().int().positive().optional().nullable(),
      })
      .parse(req.body);

    if ((PRIVILEGED_ROLE_CODES as readonly string[]).includes(body.roleCode)) {
      throw new AppError("Cannot assign privileged roles", 403);
    }

    const isOrgRole = (ASSIGNABLE_ORG_STAFF_ROLE_CODES as readonly string[]).includes(body.roleCode);
    const isSchoolStaffRole = (ASSIGNABLE_SCHOOL_STAFF_ROLE_CODES as readonly string[]).includes(
      body.roleCode,
    );
    const isSchoolAdmin = body.roleCode === "SCHOOL_ADMIN";
    if (!isOrgRole && !isSchoolStaffRole && !isSchoolAdmin) {
      throw new AppError("Role is not assignable", 400);
    }
    if (isSchoolAdmin && !canAssignSchoolAdmin(actor)) {
      throw new AppError("Only org owners or school admins can assign SCHOOL_ADMIN", 403);
    }
    if (isOrgRole && !actor.isSuperAdmin && !actor.permissions.includes("org.staff.manage")) {
      throw new AppError("Organization staff permission required", 403);
    }

    const target = await prisma.user.findFirst({
      where: { id: userId, organizationId: orgId },
      include: {
        roles: { include: { role: true } },
        memberships: { where: { organizationId: orgId } },
      },
    });
    if (!target) throw new AppError("User not found", 404);
    if (target.memberships.some((m) => m.membershipType === "OWNER")) {
      throw new AppError("Cannot change owner role assignment", 400);
    }
    if (
      target.roles.some((ur) =>
        (PRIVILEGED_ROLE_CODES as readonly string[]).includes(ur.role.roleCode),
      )
    ) {
      throw new AppError("Cannot reassign privileged roles", 403);
    }

    const schoolId = isOrgRole ? null : (body.schoolId ?? target.schoolId);
    if (!isOrgRole) {
      if (!schoolId) throw new AppError("schoolId required for school roles", 400);
      await assertSchoolAccess(actor, schoolId);
    }

    const role = await findAssignableRole(prisma, {
      organizationId: orgId,
      schoolId,
      roleCode: body.roleCode,
    });
    if (!role || role.isSystem) throw new AppError("Role not found", 404);

    await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({
        where: {
          userId,
          role: { roleCode: { notIn: [...PRIVILEGED_ROLE_CODES] } },
        },
      });
      await tx.userRole.create({ data: { userId, roleId: role.id } });
    });

    return sendSuccess(res, { ok: true, roleCode: body.roleCode }, "Role assigned");
  };

  unassignUserRole = async (req: Request, res: Response) => {
    const orgId = getUserOrgId(req.user!);
    const userId = Number(req.params.userId);
    const roleId = Number(req.params.roleId);

    const target = await prisma.user.findFirst({
      where: { id: userId, organizationId: orgId },
    });
    if (!target) throw new AppError("User not found", 404);
    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (role && (PRIVILEGED_ROLE_CODES as readonly string[]).includes(role.roleCode)) {
      throw new AppError("Cannot remove privileged roles", 403);
    }

    await prisma.userRole.deleteMany({ where: { userId, roleId } });
    return sendSuccess(res, { ok: true }, "Role removed");
  };
}

const controller = new RbacController();
const router = Router();

router.get(
  "/permissions",
  authenticate,
  requireAnyPermission("org.rbac.read", "org.staff.read", "school.rbac.manage"),
  asyncHandler(controller.listPermissions),
);

router.get(
  "/templates",
  authenticate,
  requireAnyPermission("org.rbac.read", "org.roles.configure"),
  asyncHandler(controller.listTemplates),
);

router.get(
  "/org-roles",
  authenticate,
  requireAnyPermission("org.rbac.read", "org.roles.configure", "org.rbac.manage"),
  asyncHandler(controller.listOrgRoles),
);

router.put(
  "/org-roles/:roleId/permissions",
  authenticate,
  requireAnyPermission("org.rbac.manage", "org.roles.configure"),
  asyncHandler(controller.setOrgRolePermissions),
);

router.get(
  "/schools/:schoolId/roles",
  authenticate,
  requireAnyPermission(
    "school.rbac.manage",
    "org.rbac.manage",
    "org.roles.configure",
    "org.rbac.read",
  ),
  asyncHandler(controller.listSchoolRoles),
);

router.put(
  "/schools/:schoolId/roles/:roleId/permissions",
  authenticate,
  requireAnyPermission("school.rbac.manage", "org.rbac.manage", "org.roles.configure"),
  asyncHandler(controller.setSchoolRolePermissions),
);

router.get(
  "/assignable-roles",
  authenticate,
  requireAnyPermission("org.staff.manage", "school.staff.manage", "school.users.manage"),
  asyncHandler(controller.assignableRoles),
);

router.post(
  "/users/:userId/roles",
  authenticate,
  requireAnyPermission("org.staff.manage", "school.staff.manage"),
  asyncHandler(controller.assignUserRole),
);

router.delete(
  "/users/:userId/roles/:roleId",
  authenticate,
  requireAnyPermission("org.staff.manage", "school.staff.manage"),
  asyncHandler(controller.unassignUserRole),
);

// Backward-compatible aliases
router.get(
  "/roles",
  authenticate,
  requireAnyPermission("org.rbac.read", "org.staff.read"),
  asyncHandler(controller.listOrgRoles),
);

export const rbacRoutes = router;
