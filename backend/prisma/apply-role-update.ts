/**
 * One-off: bring existing organizations and schools up to the current role list.
 *
 *   - adds the Librarian, HR Manager and Receptionist roles everywhere
 *   - lets Accountants read notices
 *   - limits plain Staff to their own things. The old default let every guard and peon
 *     see all students and the school's fee totals.
 *
 * A Staff role that a school has changed itself is reported and left alone. Nobody's
 * role is changed: people who look like a librarian, receptionist or HR manager by
 * designation are listed so an admin can move them.
 *
 *   npx tsx prisma/apply-role-update.ts           # dry run: prints the plan
 *   npx tsx prisma/apply-role-update.ts --apply   # writes the changes
 *
 * People get the new access the next time they sign in or their session refreshes.
 */
import { PrismaClient } from "../src/generated/prisma";
import { orgScopeKey, schoolScopeKey, seedOrganizationRoles, seedSchoolRoles, systemScopeKey } from "../src/common/rbac";
import { ROLE_TEMPLATES } from "./role-templates";

const prisma = new PrismaClient();
const NEW_ROLES = ["LIBRARIAN", "HR_MANAGER", "RECEPTIONIST"];
const OLD_STAFF = ["school.academics.read", "school.attendance.read", "school.fees.read", "school.students.read"];

const template = (code: string) => {
  const t = ROLE_TEMPLATES.find((r) => r.code === code);
  if (!t || t.permissions === "*") throw new Error(`No template for ${code}`);
  return { name: t.name, permissions: t.permissions };
};

async function main() {
  const apply = process.argv.includes("--apply");
  const say = (text: string) => console.log(`${apply ? "" : "[plan] "}${text}`);
  const permissionId = new Map(
    (await prisma.permission.findMany({ select: { id: true, permissionCode: true } })).map((p) => [p.permissionCode, p.id]),
  );
  const idOf = (code: string) => {
    const id = permissionId.get(code);
    if (!id) throw new Error(`Permission ${code} is missing. Run "npm run prisma:seed" first.`);
    return id;
  };

  // 1. System templates for the new roles
  for (const code of NEW_ROLES) {
    const scopeKey = systemScopeKey(code);
    const { name, permissions } = template(code);
    const permissionIds = permissions.map(idOf);
    if (await prisma.role.findUnique({ where: { scopeKey } })) continue;
    say(`add template ${name}`);
    if (!apply) continue;
    await prisma.role.create({
      data: {
        roleCode: code,
        roleName: name,
        scopeKey,
        isSystem: true,
        isDefault: true,
        sourceTemplateCode: code,
        rolePermissions: { create: permissionIds.map((id) => ({ permissionId: id })) },
      },
    });
  }

  // 2. Copies in every organization and school
  const orgs = await prisma.organization.findMany({ select: { id: true, schools: { select: { id: true } } } });
  const existing = new Set((await prisma.role.findMany({ select: { scopeKey: true } })).map((r) => r.scopeKey));
  for (const org of orgs) {
    const missing = NEW_ROLES.filter((c) => !existing.has(orgScopeKey(org.id, c)));
    if (missing.length) {
      say(`organization ${org.id}: add ${missing.join(", ")}`);
      if (apply) await seedOrganizationRoles(prisma, org.id);
    }
    for (const school of org.schools) {
      const lacking = NEW_ROLES.filter((c) => !existing.has(schoolScopeKey(school.id, c)));
      if (!lacking.length) continue;
      say(`school ${school.id}: add ${lacking.join(", ")}`);
      if (apply) await seedSchoolRoles(prisma, org.id, school.id);
    }
  }

  // 3. Accountant and Staff permissions, templates and copies alike
  const roles = await prisma.role.findMany({
    where: { roleCode: { in: ["ACCOUNTANT", "STAFF"] } },
    include: { rolePermissions: { include: { permission: { select: { permissionCode: true } } } } },
  });
  const notices = "school.communication.read";
  for (const role of roles) {
    const held = role.rolePermissions.map((rp) => rp.permission.permissionCode).sort();
    const isOldStaff = role.roleCode === "STAFF" && held.join() === OLD_STAFF.join();
    if (role.roleCode === "STAFF" && !isOldStaff) {
      if (held.join() !== notices) say(`${role.scopeKey}: changed by the school, left alone (${held.join(", ") || "no permissions"})`);
      continue;
    }
    const remove = isOldStaff ? OLD_STAFF : [];
    const add = held.includes(notices) ? [] : [notices];
    if (!remove.length && !add.length) continue;
    say(`${role.scopeKey}: -[${remove.join(", ")}] +[${add.join(", ")}]`);
    if (!apply) continue;
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: { in: remove.map(idOf) } } }),
      prisma.rolePermission.createMany({ data: add.map((c) => ({ roleId: role.id, permissionId: idOf(c) })), skipDuplicates: true }),
    ]);
  }

  // 4. People an admin may want to move. Never changed here.
  const people = await prisma.staff.findMany({
    where: {
      user: { roles: { some: { role: { roleCode: "STAFF" } } } },
      OR: ["librar", "reception", "front desk", "hr ", "human resource"].map((word) => ({
        designation: { contains: word, mode: "insensitive" as const },
      })),
    },
    select: { id: true, designation: true, schoolId: true },
  });
  for (const p of people) console.log(`Consider a new role for staff #${p.id} (${p.designation}, school ${p.schoolId})`);
  console.log(apply ? "Done." : "Nothing was written. Run again with --apply to write this.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
