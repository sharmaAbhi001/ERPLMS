import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma";
import { SCHOOL_DEFAULT_ROLE_CODES, systemScopeKey } from "../src/common/rbac";
import { PERMISSIONS, ROLE_TEMPLATES } from "./role-templates";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding module catalog and ENTERPRISE entitlements…");
  const { seedModuleCatalog, ensureOrgEnterpriseSubscription, ensureSchoolSubscription } =
    await import("../src/common/entitlements");
  await seedModuleCatalog();
  const allOrgsEarly = await prisma.organization.findMany({ select: { id: true } });
  for (const org of allOrgsEarly) {
    await ensureOrgEnterpriseSubscription(org.id);
    const schools = await prisma.school.findMany({
      where: { organizationId: org.id },
      select: { id: true },
    });
    for (const s of schools) {
      await ensureSchoolSubscription(s.id, org.id);
    }
  }
  console.log("Module catalog + ENTERPRISE entitlements seeded.");

  console.log("Upserting permission catalog…");
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { permissionCode: p.code },
      create: {
        permissionCode: p.code,
        permissionName: p.name,
        module: p.module,
        action: p.action,
        scopeLevel: p.scopeLevel,
        description: p.description,
        isActive: true,
        isDeleted: false,
      },
      update: {
        permissionName: p.name,
        module: p.module,
        action: p.action,
        scopeLevel: p.scopeLevel,
        description: p.description,
        isActive: true,
        isDeleted: false,
      },
    });
  }

  const allPermissions = await prisma.permission.findMany({
    where: { isDeleted: false, isActive: true },
  });
  const byCode = new Map(allPermissions.map((p) => [p.permissionCode, p]));

  for (const t of ROLE_TEMPLATES) {
    const scopeKey = systemScopeKey(t.code);
    const role = await prisma.role.upsert({
      where: { scopeKey },
      create: {
        roleCode: t.code,
        roleName: t.name,
        scopeKey,
        isSystem: true,
        isDefault: true,
        appliesToSchoolDefaults: false,
        sourceTemplateCode: t.code,
      },
      update: {
        roleName: t.name,
        isSystem: true,
        roleCode: t.code,
      },
    });

    const codes =
      t.permissions === "*"
        ? allPermissions.map((p) => p.permissionCode)
        : t.permissions;

    const wantedIds: number[] = [];
    for (const code of codes) {
      const perm = byCode.get(code);
      if (!perm) continue;
      wantedIds.push(perm.id);
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: perm.id },
        },
        create: { roleId: role.id, permissionId: perm.id },
        update: {},
      });
    }

    // Reconcile: a system template must mirror its definition exactly, otherwise a
    // permission removed here (e.g. STUDENT losing school.fees.read) would survive
    // forever on already-seeded databases. Only system templates are reconciled --
    // org/school clones stay under tenant control.
    const removed = await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permissionId: { notIn: wantedIds } },
    });
    if (removed.count > 0) {
      console.log(`  ${t.code}: revoked ${removed.count} stale permission link(s)`);
    }
  }

  const email =
    process.env.SUPER_ADMIN_EMAIL?.toLowerCase() ?? "superadmin@erplms.local";
  const password = process.env.SUPER_ADMIN_PASSWORD ?? "SuperAdmin@123";
  const passwordHash = await bcrypt.hash(password, 12);

  const superRole = await prisma.role.findUnique({
    where: { scopeKey: systemScopeKey("SUPER_ADMIN") },
  });
  if (!superRole) throw new Error("SUPER_ADMIN template missing");

  const user = await prisma.user.upsert({
    where: { emailId: email },
    create: {
      emailId: email,
      password: passwordHash,
      isVerified: true,
      isActive: true,
    },
    update: {
      isVerified: true,
      isActive: true,
    },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: superRole.id } },
    create: { userId: user.id, roleId: superRole.id },
    update: {},
  });

  // Remap existing orgs/schools that still use system roles into scoped clones
  try {
  const orgs = await prisma.organization.findMany({ select: { id: true } });
  const { seedOrganizationRoles, seedSchoolRoles, orgScopeKey, schoolScopeKey } =
    await import("../src/common/rbac");

  for (const org of orgs) {
    await seedOrganizationRoles(prisma, org.id);
    const members = await prisma.organizationMember.findMany({
      where: { organizationId: org.id },
      include: { user: { include: { roles: { include: { role: true } } } } },
    });
    for (const m of members) {
      const desired =
        m.membershipType === "OWNER"
          ? "ORG_OWNER"
          : m.user.roles[0]?.role.roleCode &&
              ["ORG_STAFF", "ORG_ADMIN", "ORG_OWNER"].includes(m.user.roles[0].role.roleCode)
            ? m.user.roles[0].role.roleCode
            : m.user.schoolId
              ? m.user.roles[0]?.role.roleCode ?? "STAFF"
              : "ORG_STAFF";

      if (m.user.schoolId) {
        // school roles seeded below
        continue;
      }

      const scoped = await prisma.role.findUnique({
        where: { scopeKey: orgScopeKey(org.id, desired) },
      });
      if (!scoped) continue;
      await prisma.userRole.deleteMany({ where: { userId: m.userId } });
      await prisma.userRole.create({
        data: { userId: m.userId, roleId: scoped.id },
      });
    }

    const schools = await prisma.school.findMany({
      where: { organizationId: org.id },
    });
    for (const school of schools) {
      await seedSchoolRoles(prisma, org.id, school.id);
      const schoolUsers = await prisma.user.findMany({
        where: { organizationId: org.id, schoolId: school.id },
        include: { roles: { include: { role: true } } },
      });
      for (const su of schoolUsers) {
        const code = su.roles[0]?.role.roleCode ?? "STAFF";
        // Already on this school's own roles (including roles the school made itself): leave alone.
        if (su.roles.length && su.roles.every((r) => r.role.schoolId === school.id)) continue;
        const roleCode = (SCHOOL_DEFAULT_ROLE_CODES as readonly string[]).includes(code) ? code : "STAFF";
        const scoped = await prisma.role.findUnique({
          where: { scopeKey: schoolScopeKey(school.id, roleCode) },
        });
        if (!scoped) continue;
        await prisma.userRole.deleteMany({ where: { userId: su.id } });
        await prisma.userRole.create({
          data: { userId: su.id, roleId: scoped.id },
        });
      }
    }
  }
  } catch (err) {
    console.warn("Role remap skipped (connection dropped). Catalog and permissions already saved.", err);
  }

  console.log(`Seed complete. Super admin: ${email}`);
  console.log("Templates + permission catalog upserted. Org/school roles remapped when present.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
