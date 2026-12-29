import { prisma } from "../infrastructure/prisma/prisma.client";
import { AppError } from "./AppError";
import { getUserOrgId, assertSchoolScope } from "./tenant";
import { isPortalActor } from "./rbac";
import type { AuthUser } from "../types/express";

export { PORTAL_ROLE_CODES, isPortalActor } from "./rbac";

/**
 * Guard for school-wide directories, registers and reports.
 *
 * `assertSchoolAccess` only proves the caller belongs to the school -- which every
 * student in it does. Staff-wide listings need this second gate so that re-granting a
 * broad `school.*.read` code to the STUDENT/PARENT role cannot reopen the school's
 * records to the families in it.
 */
export function assertStaffActor(user: AuthUser) {
  if (user.isSuperAdmin) return;
  if (isPortalActor(user)) {
    throw new AppError(
      "Student and parent accounts can only view their own records",
      403,
    );
  }
}

export async function assertSchoolAccess(user: AuthUser, schoolId: number) {
  const school = await prisma.school.findUnique({ where: { id: schoolId } });
  if (!school) throw new AppError("School not found", 404);
  if (!user.isSuperAdmin) {
    const orgId = user.organizationId ?? getUserOrgId(user);
    if (school.organizationId !== orgId) throw new AppError("Access denied", 403);
    assertSchoolScope(user, schoolId, school.organizationId);
  }
  return school;
}

export async function assertEnrollmentInSchool(enrollmentId: number, schoolId: number) {
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { id: enrollmentId, schoolId },
  });
  if (!enrollment) throw new AppError("Enrollment not found", 404);
  return enrollment;
}

/**
 * Resolve which students the caller is personally entitled to, as themselves or as a
 * guardian. Returns null for a pure staff account (no student/parent profile here).
 */
export async function resolveOwnStudentIds(
  user: AuthUser,
  schoolId: number,
): Promise<number[] | null> {
  const [student, parent] = await Promise.all([
    prisma.student.findFirst({
      where: { userId: user.id, schoolId },
      select: { id: true },
    }),
    prisma.parent.findFirst({
      where: { userId: user.id, schoolId },
      select: { parentStudents: { select: { studentId: true } } },
    }),
  ]);
  if (!student && !parent) return null;
  const ids = new Set<number>();
  if (student) ids.add(student.id);
  for (const link of parent?.parentStudents ?? []) ids.add(link.studentId);
  return Array.from(ids);
}

/**
 * Single authority for "may this caller see this student's row?".
 *
 * Order matters: the self/guardian link is checked before any permission fallback, so
 * an account that IS a student or parent here can never widen its reach by also
 * holding a staff read code.
 */
export async function assertStudentReadable(
  user: AuthUser,
  schoolId: number,
  studentId: number,
  staffPermissions: string[],
) {
  if (user.isSuperAdmin) return;

  const ownIds = await resolveOwnStudentIds(user, schoolId);
  if (ownIds !== null) {
    if (ownIds.includes(studentId)) return;
    throw new AppError("Access denied", 403);
  }

  if (staffPermissions.some((code) => user.permissions.includes(code))) return;
  throw new AppError("Access denied", 403);
}

/** Same rule, addressed by enrollment id. Returns the enrollment when allowed. */
export async function assertEnrollmentReadable(
  user: AuthUser,
  enrollmentId: number,
  schoolId: number,
  staffPermissions: string[],
) {
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { id: enrollmentId, schoolId },
  });
  if (!enrollment) throw new AppError("Enrollment not found", 404);
  await assertStudentReadable(user, schoolId, enrollment.studentId, staffPermissions);
  return enrollment;
}

/**
 * Write-side variant: a student/parent may act for their own enrollment, and staff
 * holding `managePermission` may act for any enrollment in the school.
 */
export async function assertEnrollmentActor(
  user: AuthUser,
  enrollmentId: number,
  schoolId: number,
  managePermission: string,
) {
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { id: enrollmentId, schoolId },
    include: {
      student: {
        select: {
          userId: true,
          parentStudents: { select: { parent: { select: { userId: true } } } },
        },
      },
    },
  });
  if (!enrollment) throw new AppError("Enrollment not found", 404);
  if (enrollment.student.userId === user.id) return enrollment;
  if (enrollment.student.parentStudents.some((ps) => ps.parent.userId === user.id)) {
    return enrollment;
  }
  if (user.isSuperAdmin) return enrollment;
  // Portal actors fall through to a denial even if a tenant granted them the manage
  // code: the two branches above are the only way they can reach an enrollment.
  if (!isPortalActor(user) && user.permissions.includes(managePermission)) {
    return enrollment;
  }
  throw new AppError("Access denied", 403);
}

export function parseId(value: string | string[] | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new AppError("Invalid id", 400);
  return n;
}
