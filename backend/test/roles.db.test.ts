/** Runs against the local database filled by prisma/seed-org-test.ts; skipped without it. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL ?? "";
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

describe.skipIf(!local)("starting roles", () => {
  let prisma: typeof import("../src/infrastructure/prisma/prisma.client").prisma;
  let rbac: typeof import("../src/common/rbac");
  const slug = `roles-test-${Date.now()}`;
  const newOrg = (n: number) => prisma.organization.create({ data: { name: `Roles test ${n}`, slug: `${slug}-${n}` } });
  const codesOf = async (organizationId: number) =>
    new Map(
      (
        await prisma.role.findMany({
          where: { organizationId, schoolId: null },
          include: { rolePermissions: { include: { permission: true } } },
        })
      ).map((r) => [r.roleCode, r.rolePermissions.map((p) => p.permission.permissionCode).sort()]),
    );

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, REDIS_URL: "" });
    ({ prisma } = await import("../src/infrastructure/prisma/prisma.client"));
    rbac = await import("../src/common/rbac");
  });
  afterAll(async () => {
    await prisma?.role.deleteMany({ where: { organization: { slug: { startsWith: slug } } } });
    await prisma?.organization.deleteMany({ where: { slug: { startsWith: slug } } });
    await prisma?.$disconnect();
  });

  it("gives a new organization every role, and plain staff no school records", async () => {
    const org = await newOrg(1);
    await rbac.seedOrganizationRoles(prisma, org.id);
    const roles = await codesOf(org.id);
    for (const code of rbac.SCHOOL_DEFAULT_ROLE_CODES) expect(roles.has(code), code).toBe(true);
    expect(roles.get("STAFF")).toEqual(["school.communication.read"]);
    expect(roles.get("LIBRARIAN")).toContain("school.library.manage");
    expect(roles.get("RECEPTIONIST")?.some((c) => /fees|payroll|exams/.test(c))).toBe(false);
    expect(roles.get("HR_MANAGER")?.some((c) => /students|fees/.test(c))).toBe(false);
  });

  it("still creates an organization when the database has no template for the later roles", async () => {
    const rolledBack = new Error("undo");
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.role.deleteMany({ where: { scopeKey: rbac.systemScopeKey("LIBRARIAN") } });
        const org = await tx.organization.create({ data: { name: "Roles test 2", slug: `${slug}-2` } });
        await rbac.seedOrganizationRoles(tx, org.id);
        const roles = await tx.role.findMany({ where: { organizationId: org.id } });
        expect(roles.map((r) => r.roleCode)).toContain("TEACHER");
        expect(roles.map((r) => r.roleCode)).not.toContain("LIBRARIAN");
        throw rolledBack;
      }),
    ).rejects.toBe(rolledBack);
  });
});
