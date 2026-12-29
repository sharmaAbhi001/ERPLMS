/**
 * One-off: move existing schools' TEACHER roles to row-scoped permissions.
 *
 * Every school owns a copy of each default role (scopeKey `school:<id>:TEACHER`), and
 * the seed only reconciles the *system* templates, so changing the TEACHER template
 * does not reach schools created before it. This script brings those copies in line:
 *
 *   school.students.read     -> school.students.read.assigned
 *   school.attendance.read   -> school.attendance.read.assigned
 *   school.attendance.manage -> school.attendance.manage.assigned
 *   school.exams.read        -> school.exams.read.assigned
 *   school.exams.manage      -> school.exams.manage.assigned
 *   (adds)                      school.fees.read.assigned
 *
 * Any other permission on the role (custom grants made in the RBAC matrix) is left
 * alone. Run `npm run prisma:seed` first so the new codes exist.
 *
 *   npx tsx prisma/apply-teacher-scope.ts           # dry run: prints the plan
 *   npx tsx prisma/apply-teacher-scope.ts --apply   # writes the changes
 *
 * Teachers pick up the new permissions on their next login or token refresh.
 */
import { PrismaClient } from "../src/generated/prisma";

const prisma = new PrismaClient();

const SWAP: Record<string, string> = {
  "school.students.read": "school.students.read.assigned",
  "school.attendance.read": "school.attendance.read.assigned",
  "school.attendance.manage": "school.attendance.manage.assigned",
  "school.exams.read": "school.exams.read.assigned",
  "school.exams.manage": "school.exams.manage.assigned",
};
const ADD = ["school.fees.read.assigned"];

async function main() {
  const apply = process.argv.includes("--apply");
  const codes = [...Object.keys(SWAP), ...Object.values(SWAP), ...ADD];
  const perms = await prisma.permission.findMany({ where: { permissionCode: { in: codes } } });
  const byCode = new Map(perms.map((p) => [p.permissionCode, p.id]));
  const missing = codes.filter((c) => !byCode.has(c));
  if (missing.length) {
    throw new Error(`Run the seed first; missing permission codes: ${missing.join(", ")}`);
  }

  const roles = await prisma.role.findMany({
    where: { roleCode: "TEACHER", schoolId: { not: null }, isSystem: false },
    include: { rolePermissions: { include: { permission: true } } },
  });

  let changed = 0;
  for (const role of roles) {
    const held = new Set(role.rolePermissions.map((rp) => rp.permission.permissionCode));
    const remove = Object.keys(SWAP).filter((c) => held.has(c));
    const add = [
      ...remove.map((c) => SWAP[c]),
      ...ADD,
    ].filter((c) => !held.has(c));
    if (!remove.length && !add.length) continue;
    changed += 1;
    console.log(
      `${apply ? "Updating" : "Would update"} ${role.scopeKey}: -[${remove.join(", ")}] +[${add.join(", ")}]`,
    );
    if (!apply) continue;
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({
        where: { roleId: role.id, permissionId: { in: remove.map((c) => byCode.get(c)!) } },
      }),
      prisma.rolePermission.createMany({
        data: add.map((c) => ({ roleId: role.id, permissionId: byCode.get(c)! })),
        skipDuplicates: true,
      }),
    ]);
  }

  console.log(
    `${roles.length} school TEACHER role(s) checked, ${changed} ${apply ? "updated" : "to update"}.` +
      (apply || !changed ? "" : " Re-run with --apply to write."),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
