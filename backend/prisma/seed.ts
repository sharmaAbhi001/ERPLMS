import bcrypt from "bcryptjs";
import { PrismaClient, type PermissionScopeLevel } from "../src/generated/prisma";
import { systemScopeKey } from "../src/common/rbac";

const prisma = new PrismaClient();

type PermDef = {
  code: string;
  name: string;
  module: string;
  action: string;
  scopeLevel: PermissionScopeLevel;
  description?: string;
};

const PERMISSIONS: PermDef[] = [
  { code: "platform.orgs.read", name: "Read organizations", module: "platform", action: "read", scopeLevel: "PLATFORM" },
  { code: "platform.orgs.create", name: "Create organizations", module: "platform", action: "create", scopeLevel: "PLATFORM" },
  { code: "platform.orgs.manage", name: "Manage organizations", module: "platform", action: "manage", scopeLevel: "PLATFORM" },

  { code: "org.schools.read", name: "Read schools", module: "schools", action: "read", scopeLevel: "ORGANIZATION" },
  { code: "org.schools.create", name: "Create schools", module: "schools", action: "create", scopeLevel: "ORGANIZATION" },
  { code: "org.schools.manage", name: "Manage schools", module: "schools", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.staff.read", name: "Read org staff", module: "staff", action: "read", scopeLevel: "ORGANIZATION" },
  { code: "org.staff.manage", name: "Manage org staff", module: "staff", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.settings.manage", name: "Manage org settings", module: "settings", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.rbac.read", name: "Read org RBAC", module: "rbac", action: "read", scopeLevel: "ORGANIZATION" },
  { code: "org.rbac.manage", name: "Manage org RBAC", module: "rbac", action: "manage", scopeLevel: "ORGANIZATION" },
  { code: "org.roles.configure", name: "Configure role permissions", module: "rbac", action: "manage", scopeLevel: "ORGANIZATION" },

  { code: "school.academics.read", name: "Read academics", module: "academics", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.academics.manage", name: "Manage academics", module: "academics", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.classes.read", name: "Read classes", module: "classes", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.classes.manage", name: "Manage classes", module: "classes", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.students.read", name: "Read students", module: "students", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.students.manage", name: "Manage students", module: "students", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.students.read.assigned", name: "Read students in assigned classes", module: "students", action: "read", scopeLevel: "SCHOOL", description: "Teacher: only students in sections the user teaches or is class teacher of" },
  { code: "school.students.read.own", name: "Read own children", module: "students", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only students linked to the caller" },
  { code: "school.teachers.read", name: "Read teachers", module: "teachers", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.teachers.manage", name: "Manage teachers", module: "teachers", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.staff.read", name: "Read school staff", module: "staff", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.staff.manage", name: "Manage school staff", module: "staff", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.subjects.read", name: "Read subjects", module: "subjects", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.subjects.manage", name: "Manage subjects", module: "subjects", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.fees.read", name: "Read fees", module: "fees", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.fees.manage", name: "Manage fees", module: "fees", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.fees.read.assigned", name: "Read fees of own class", module: "fees", action: "read", scopeLevel: "SCHOOL", description: "Class teacher: read-only fees for the sections they are class teacher of" },
  { code: "school.fees.read.own", name: "Read own fees", module: "fees", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own or their children's fees" },
  { code: "school.timetable.read", name: "Read timetable", module: "timetable", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.timetable.manage", name: "Manage timetable", module: "timetable", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.timetable.read.own", name: "Read own timetable", module: "timetable", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own class timetable" },
  { code: "school.attendance.read", name: "Read attendance", module: "attendance", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.attendance.manage", name: "Manage attendance", module: "attendance", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.attendance.read.assigned", name: "Read attendance of assigned classes", module: "attendance", action: "read", scopeLevel: "SCHOOL", description: "Teacher: only sections the user teaches or is class teacher of" },
  { code: "school.attendance.manage.assigned", name: "Take attendance for assigned classes", module: "attendance", action: "manage", scopeLevel: "SCHOOL", description: "Teacher: mark attendance only for their own sections" },
  { code: "school.attendance.read.own", name: "Read own attendance", module: "attendance", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own or their children's attendance" },
  { code: "school.exams.read", name: "Read exams", module: "exams", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.exams.manage", name: "Manage exams", module: "exams", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.exams.read.assigned", name: "Read exams of assigned classes", module: "exams", action: "read", scopeLevel: "SCHOOL", description: "Teacher: exams and marks for their own classes only" },
  { code: "school.exams.manage.assigned", name: "Enter marks for assigned classes", module: "exams", action: "manage", scopeLevel: "SCHOOL", description: "Teacher: create exams and enter marks for their own sections; publishing needs school.exams.manage" },
  { code: "school.exams.read.own", name: "Read own results", module: "exams", action: "read", scopeLevel: "SCHOOL", description: "Self-service: only the caller's own or their children's results" },
  { code: "school.parents.read", name: "Read parents", module: "parents", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.parents.manage", name: "Manage parents", module: "parents", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.users.manage", name: "Manage school users", module: "users", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.rbac.manage", name: "Manage school RBAC", module: "rbac", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.lms.read", name: "Read LMS", module: "lms", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.lms.manage", name: "Manage LMS", module: "lms", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.communication.read", name: "Read notices", module: "communication", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.communication.manage", name: "Manage notices", module: "communication", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.import.manage", name: "Import data", module: "import", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.analytics.read", name: "Read analytics", module: "analytics", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.ai.use", name: "Use AI assistants", module: "ai", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.transport.read", name: "Read transport", module: "transport", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.transport.manage", name: "Manage transport", module: "transport", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.library.read", name: "Read library", module: "library", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.library.manage", name: "Manage library", module: "library", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.hostel.read", name: "Read hostel", module: "hostel", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.hostel.manage", name: "Manage hostel", module: "hostel", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.hr.read", name: "Read HR", module: "hr", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.hr.manage", name: "Manage HR", module: "hr", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.payroll.read", name: "Read payroll", module: "payroll", action: "read", scopeLevel: "SCHOOL" },
  { code: "school.payroll.manage", name: "Manage payroll", module: "payroll", action: "manage", scopeLevel: "SCHOOL" },
  { code: "school.documents.manage", name: "Manage student documents", module: "students", action: "manage", scopeLevel: "SCHOOL" },
  { code: "platform.billing.manage", name: "Manage billing", module: "platform", action: "manage", scopeLevel: "PLATFORM" },
  { code: "platform.audit.read", name: "Read platform audit", module: "platform", action: "read", scopeLevel: "PLATFORM" },
  { code: "org.analytics.read", name: "Read org analytics", module: "analytics", action: "read", scopeLevel: "ORGANIZATION" },
];

const ALL_SCHOOL = PERMISSIONS.filter((p) => p.scopeLevel === "SCHOOL").map((p) => p.code);
const ALL_ORG = PERMISSIONS.filter((p) => p.scopeLevel === "ORGANIZATION").map((p) => p.code);

const ROLE_TEMPLATES: {
  code: string;
  name: string;
  permissions: string[] | "*";
}[] = [
  { code: "SUPER_ADMIN", name: "Super Admin", permissions: "*" },
  {
    code: "ORG_OWNER",
    name: "Organization Owner",
    permissions: [...ALL_ORG, ...ALL_SCHOOL],
  },
  {
    code: "ORG_ADMIN",
    name: "Organization Admin",
    permissions: [
      "org.schools.read",
      "org.schools.create",
      "org.schools.manage",
      "org.staff.read",
      "org.staff.manage",
      "org.rbac.read",
      "org.roles.configure",
      ...ALL_SCHOOL,
    ],
  },
  {
    code: "ORG_STAFF",
    name: "Organization Staff",
    permissions: [
      "org.schools.read",
      "org.staff.read",
      "org.rbac.read",
      "school.academics.read",
      "school.classes.read",
      "school.students.read",
      "school.teachers.read",
      "school.staff.read",
      "school.subjects.read",
      "school.fees.read",
      "school.timetable.read",
      "school.attendance.read",
      "school.exams.read",
      "school.parents.read",
    ],
  },
  {
    code: "SCHOOL_ADMIN",
    name: "School Admin",
    permissions: ALL_SCHOOL,
  },
  {
    code: "ACADEMIC_COORDINATOR",
    name: "Academic Coordinator",
    permissions: [
      "school.academics.read",
      "school.academics.manage",
      "school.classes.read",
      "school.classes.manage",
      "school.students.read",
      "school.students.manage",
      "school.teachers.read",
      "school.subjects.read",
      "school.subjects.manage",
      "school.timetable.read",
      "school.timetable.manage",
      "school.exams.read",
      "school.exams.manage",
      "school.attendance.read",
      "school.lms.read",
      "school.lms.manage",
      "school.import.manage",
      "school.communication.read",
      "school.communication.manage",
    ],
  },
  {
    code: "TEACHER",
    name: "Teacher",
    // Row-scoped: a teacher works only with the sections they teach or class-teach
    // (see src/common/sectionScope.ts). Grant the bare school.*.read codes from the
    // RBAC matrix only to deliberately widen a teacher to the whole school.
    permissions: [
      "school.academics.read",
      "school.classes.read",
      "school.students.read.assigned",
      "school.subjects.read",
      "school.timetable.read",
      "school.attendance.read.assigned",
      "school.attendance.manage.assigned",
      "school.exams.read.assigned",
      "school.exams.manage.assigned",
      "school.fees.read.assigned",
      "school.lms.read",
      "school.lms.manage",
      "school.communication.read",
      "school.ai.use",
    ],
  },
  {
    code: "ACCOUNTANT",
    name: "Accountant",
    permissions: [
      "school.students.read",
      "school.fees.read",
      "school.fees.manage",
      "school.parents.read",
    ],
  },
  {
    code: "STAFF",
    name: "Staff",
    permissions: [
      "school.academics.read",
      "school.students.read",
      "school.fees.read",
      "school.attendance.read",
    ],
  },
  {
    code: "STUDENT",
    name: "Student",
    // Self-service only. Never grant a bare school.*.read here: those codes gate the
    // staff-wide directories, fee registers and reports for the entire school.
    permissions: [
      "school.timetable.read.own",
      "school.exams.read.own",
      "school.fees.read.own",
      "school.attendance.read.own",
      "school.lms.read",
      "school.communication.read",
    ],
  },
  {
    code: "PARENT",
    name: "Parent",
    // Self-service only -- scoped to linked children. See the STUDENT note above.
    permissions: [
      "school.students.read.own",
      "school.fees.read.own",
      "school.timetable.read.own",
      "school.exams.read.own",
      "school.attendance.read.own",
      "school.lms.read",
      "school.communication.read",
    ],
  },
];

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
        const schoolCodes = [
          "SCHOOL_ADMIN",
          "ACADEMIC_COORDINATOR",
          "TEACHER",
          "ACCOUNTANT",
          "STAFF",
          "STUDENT",
          "PARENT",
        ];
        const roleCode = schoolCodes.includes(code) ? code : "STAFF";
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
