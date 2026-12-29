/**
 * Row-level scoping for staff who only work with *their* classes.
 *
 * Permission codes come in three widths (see prisma/seed.ts):
 *
 *   school.<area>.read           whole school   (admin, coordinator, accountant)
 *   school.<area>.read.assigned  my sections    (teacher)
 *   school.<area>.read.own       my own record  (student, parent; see schoolAccess.ts)
 *
 * A route accepts the wide code OR the `.assigned` code, then asks this module which
 * class/section pairs the caller may touch and filters every query by that list.
 * Holding the wide code always wins, so a tenant can still widen a teacher on purpose
 * from the RBAC matrix.
 *
 * Where the sections come from:
 *   - "teaching": sections the teacher teaches (TeacherClassAssignment) plus the ones
 *     they are class teacher of (ClassTeacherAssignment). Used for students,
 *     attendance and exams.
 *   - "classTeacher": only ClassTeacherAssignment. Used for fees: a subject teacher
 *     never sees money, the class teacher sees their own class's dues.
 */
import { prisma } from "../infrastructure/prisma/prisma.client";
import { AppError } from "./AppError";
import type { AuthUser } from "../types/express";

export type SectionRef = { classId: number; sectionId: number; academicYearId: number };

export type SectionScope =
  | { all: true }
  | { all: false; sections: SectionRef[] };

export type ScopeSource = "teaching" | "classTeacher";

export type ScopeCodes = {
  /** Codes that grant the whole school, e.g. ["school.students.read", "school.students.manage"]. */
  wide: string[];
  /** Code that grants only the caller's sections, e.g. "school.students.read.assigned". */
  assigned: string;
  source?: ScopeSource;
};

/** Permission families used across modules, so routes and services agree on names. */
export const SCOPES = {
  studentsRead: {
    wide: ["school.students.read", "school.students.manage"],
    assigned: "school.students.read.assigned",
  },
  attendanceRead: {
    wide: ["school.attendance.read", "school.attendance.manage"],
    assigned: "school.attendance.read.assigned",
  },
  attendanceWrite: {
    wide: ["school.attendance.manage"],
    assigned: "school.attendance.manage.assigned",
  },
  examsRead: {
    wide: ["school.exams.read", "school.exams.manage"],
    assigned: "school.exams.read.assigned",
  },
  examsWrite: {
    wide: ["school.exams.manage"],
    assigned: "school.exams.manage.assigned",
  },
  feesRead: {
    wide: ["school.fees.read", "school.fees.manage"],
    assigned: "school.fees.read.assigned",
    source: "classTeacher",
  },
} satisfies Record<string, ScopeCodes>;

function holds(user: AuthUser, code: string) {
  return user.permissions.includes(code);
}

/** True when the caller has the whole-school form of a permission family. */
export function hasWideAccess(user: AuthUser, codes: ScopeCodes) {
  return user.isSuperAdmin || codes.wide.some((c) => holds(user, c));
}

/** True when the caller has either the wide or the assigned form. */
export function hasAnyAccess(user: AuthUser, codes: ScopeCodes) {
  return hasWideAccess(user, codes) || holds(user, codes.assigned);
}

/**
 * The sections a teacher account is linked to in this school. Returns [] when the
 * account has no teacher profile here (so an `.assigned` grant on a non-teacher
 * opens nothing rather than everything).
 */
export async function assignedSections(
  user: AuthUser,
  schoolId: number,
  source: ScopeSource,
  academicYearId?: number | null,
): Promise<SectionRef[]> {
  const teacher = await prisma.teacher.findFirst({
    where: { userId: user.id, schoolId },
    select: { id: true },
  });
  if (!teacher) return [];
  const where = {
    teacherId: teacher.id,
    schoolId,
    ...(academicYearId ? { academicYearId } : {}),
  };
  const select = { classId: true, sectionId: true, academicYearId: true } as const;
  const [classTeacher, teaching] = await Promise.all([
    prisma.classTeacherAssignment.findMany({ where, select }),
    source === "teaching"
      ? prisma.teacherClassAssignment.findMany({ where, select })
      : Promise.resolve([] as SectionRef[]),
  ]);
  const seen = new Map<string, SectionRef>();
  for (const s of [...classTeacher, ...teaching]) {
    seen.set(`${s.academicYearId}:${s.classId}:${s.sectionId}`, s);
  }
  return Array.from(seen.values());
}

/**
 * Resolve the caller's reach for one permission family.
 * Throws 403 when they hold neither the wide nor the assigned code.
 */
export async function resolveSectionScope(
  user: AuthUser,
  schoolId: number,
  codes: ScopeCodes,
  academicYearId?: number | null,
): Promise<SectionScope> {
  if (hasWideAccess(user, codes)) return { all: true };
  if (!holds(user, codes.assigned)) throw new AppError("Insufficient permissions", 403);
  const sections = await assignedSections(user, schoolId, codes.source ?? "teaching", academicYearId);
  return { all: false, sections };
}

/** Prisma `where` fragment for any model with classId/sectionId(/academicYearId) columns. */
export function sectionWhere(scope: SectionScope, opts: { withYear?: boolean } = {}) {
  if (scope.all) return {};
  if (!scope.sections.length) return { id: { in: [] as number[] } };
  return {
    OR: scope.sections.map((s) => ({
      classId: s.classId,
      sectionId: s.sectionId,
      ...(opts.withYear ? { academicYearId: s.academicYearId } : {}),
    })),
  };
}

/** Class ids the scope reaches (a class is reachable if any of its sections is). */
export function scopeClassIds(scope: SectionScope): number[] | null {
  if (scope.all) return null;
  return Array.from(new Set(scope.sections.map((s) => s.classId)));
}

export function inScope(
  scope: SectionScope,
  classId: number,
  sectionId?: number | null,
  academicYearId?: number | null,
) {
  if (scope.all) return true;
  return scope.sections.some(
    (s) =>
      s.classId === classId &&
      (sectionId == null || s.sectionId === sectionId) &&
      (academicYearId == null || s.academicYearId === academicYearId),
  );
}

export function assertInScope(
  scope: SectionScope,
  classId: number,
  sectionId?: number | null,
  academicYearId?: number | null,
) {
  if (!inScope(scope, classId, sectionId, academicYearId)) {
    throw new AppError("You can only access the classes assigned to you", 403);
  }
}

/** Load an enrollment and check it sits in the caller's scope. */
export async function assertEnrollmentInScope(scope: SectionScope, enrollmentId: number, schoolId: number) {
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { id: enrollmentId, schoolId },
    select: { id: true, classId: true, sectionId: true, academicYearId: true, studentId: true },
  });
  if (!enrollment) throw new AppError("Enrollment not found", 404);
  assertInScope(scope, enrollment.classId, enrollment.sectionId, enrollment.academicYearId);
  return enrollment;
}
