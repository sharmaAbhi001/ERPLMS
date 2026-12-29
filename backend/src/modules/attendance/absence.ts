import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, notifyFamilies, notifyUsers, plainDay, sendSuccess, usersWithPermission, writeAuditLog } from "../../common";
import { ifTableExists } from "../../common/optional-table";
import { assertSchoolAccess, resolveOwnStudentIds } from "../../common/schoolAccess";
import { SCOPES, hasAnyAccess, inScope, resolveSectionScope, sectionWhere } from "../../common/sectionScope";
import { invalidateSchoolDashboards } from "../../infrastructure/cache";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { schoolToday } from "../org-reports/report-dates";

const DAY = 86_400_000;
/** A parent may explain an absence up to a week later. */
const TELL_WITHIN_DAYS = 7;
const MAX_DAYS = 30;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((s) => new Date(`${s}T00:00:00.000Z`)).refine((d) => !Number.isNaN(d.getTime()), "Choose a real date");
const iso = (d: Date) => d.toISOString().slice(0, 10);
const span = (from: Date, to: Date) => (from.getTime() === to.getTime() ? plainDay(from) : `${plainDay(from)} to ${plainDay(to)}`);
const OPEN = ["WAITING", "ALLOWED"] as const;

/** Only the class teacher answers for a class, not every teacher who has a lesson there. */
const ANSWER = { ...SCOPES.attendanceWrite, source: "classTeacher" as const };

const familyView = (a: { id: number; fromDate: Date; toDate: Date; reason: string; status: string; answer: string | null; createdAt: Date }) => ({
  id: a.id, from: iso(a.fromDate), to: iso(a.toDate), reason: a.reason, status: a.status, answer: a.answer, createdAt: a.createdAt,
});

async function isParentOf(userId: number, studentId: number) {
  return Boolean(await prisma.parentStudent.findFirst({ where: { studentId, parent: { userId } }, select: { studentId: true } }));
}

/** Family: what was told to the school for one child. */
export async function familyList(req: Request, res: Response) {
  const q = z.object({ studentId: z.coerce.number().int().positive(), academicYearId: z.coerce.number().int().positive() }).parse(req.query);
  const schoolId = req.user!.schoolId;
  if (!schoolId) throw new AppError("Access denied", 403);
  await assertSchoolAccess(req.user!, schoolId);
  if (!(await resolveOwnStudentIds(req.user!, schoolId))?.includes(q.studentId)) throw new AppError("Access denied", 403);
  const rows = await ifTableExists(
    () => prisma.absenceReport.findMany({ where: { schoolId, status: { not: "TAKEN_BACK" }, studentEnrollment: { studentId: q.studentId, academicYearId: q.academicYearId } }, orderBy: [{ fromDate: "desc" }, { id: "desc" }] }),
    [],
  );
  return sendSuccess(res, { canReport: await isParentOf(req.user!.id, q.studentId), list: rows.map(familyView) }, "Absences");
}

export async function familyReport(req: Request, res: Response) {
  const body = z
    .object({ studentId: z.number().int().positive(), academicYearId: z.number().int().positive(), from: day, to: day, reason: z.string().trim().min(3, "Write the reason in a few words").max(500) })
    .parse(req.body);
  const user = req.user!;
  if (!user.schoolId) throw new AppError("Access denied", 403);
  await assertSchoolAccess(user, user.schoolId);
  if (!(await isParentOf(user.id, body.studentId))) throw new AppError("Only a parent can tell the school about an absence", 403);
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { studentId: body.studentId, academicYearId: body.academicYearId, schoolId: user.schoolId, status: "ACTIVE" },
    include: { student: { select: { firstName: true, lastName: true } }, academicYear: { select: { startDate: true, endDate: true } } },
  });
  if (!enrollment) throw new AppError("This child is not in a class this year", 404);
  if (body.to < body.from) throw new AppError("The last day is before the first day", 400);
  if (body.to.getTime() - body.from.getTime() >= MAX_DAYS * DAY) throw new AppError(`Choose at most ${MAX_DAYS} days. For longer, please talk to the school.`, 400);
  if (body.from.getTime() < schoolToday().getTime() - TELL_WITHIN_DAYS * DAY) throw new AppError(`You can tell the school up to ${TELL_WITHIN_DAYS} days later. For older days, please talk to the class teacher.`, 400);
  if (body.from < enrollment.academicYear.startDate || body.to > enrollment.academicYear.endDate) throw new AppError("These days are outside this school year", 400);

  const saved = await prisma.$transaction(async (tx) => {
    // One at a time per child, so a double press cannot save it twice.
    await tx.$queryRaw`SELECT id FROM "StudentEnrollment" WHERE id = ${enrollment.id} FOR UPDATE`;
    const same = await tx.absenceReport.findFirst({ where: { studentEnrollmentId: enrollment.id, status: { in: [...OPEN] }, fromDate: { lte: body.to }, toDate: { gte: body.from } } });
    if (same) throw new AppError(`You already told the school about ${span(same.fromDate, same.toDate)}`, 409);
    return tx.absenceReport.create({ data: { schoolId: enrollment.schoolId, studentEnrollmentId: enrollment.id, fromDate: body.from, toDate: body.to, reason: body.reason, reportedByUserId: user.id } });
  });

  const classTeacher = await prisma.classTeacherAssignment.findFirst({
    where: { classId: enrollment.classId, sectionId: enrollment.sectionId, academicYearId: enrollment.academicYearId, teacher: { user: { isActive: true } } },
    select: { teacher: { select: { userId: true } } },
  });
  const readers = classTeacher?.teacher.userId ? [classTeacher.teacher.userId] : await usersWithPermission(enrollment.schoolId, "school.attendance.manage");
  await notifyUsers(readers, enrollment.schoolId, "ABSENCE_REPORTED", {
    title: `${enrollment.student.firstName} ${enrollment.student.lastName} will be absent: ${span(body.from, body.to)}`,
    body: `${body.reason}. Open Absence requests to answer.`,
  });
  return sendSuccess(res, familyView(saved), "The school has been told", 201);
}

export async function familyTakeBack(req: Request, res: Response) {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const row = await prisma.absenceReport.findUnique({ where: { id }, include: { studentEnrollment: { select: { studentId: true } } } });
  if (!row || !(await isParentOf(req.user!.id, row.studentEnrollment.studentId))) throw new AppError("Absence not found", 404);
  const { count } = await prisma.absenceReport.updateMany({ where: { id, status: "WAITING" }, data: { status: "TAKEN_BACK" } });
  if (!count) throw new AppError("The school has already answered this", 409);
  return sendSuccess(res, { id }, "Taken back");
}

/** School: requests of the classes this person looks after; with `date`, only those that cover it. */
export async function schoolList(req: Request, res: Response) {
  const q = z
    .object({ schoolId: z.coerce.number().int().positive(), academicYearId: z.coerce.number().int().positive(), classId: z.coerce.number().int().positive().optional(), sectionId: z.coerce.number().int().positive().optional(), date: day.optional() })
    .parse(req.query);
  const user = req.user!;
  await assertSchoolAccess(user, q.schoolId);
  const scope = await resolveSectionScope(user, q.schoolId, SCOPES.attendanceRead, q.academicYearId);
  const answer = hasAnyAccess(user, ANSWER) ? await resolveSectionScope(user, q.schoolId, ANSWER, q.academicYearId) : null;
  const rows = await ifTableExists(
    () =>
      prisma.absenceReport.findMany({
        where: {
          schoolId: q.schoolId,
          status: { not: "TAKEN_BACK" },
          ...(q.date ? { fromDate: { lte: q.date }, toDate: { gte: q.date } } : {}),
          studentEnrollment: { academicYearId: q.academicYearId, ...(q.classId ? { classId: q.classId } : {}), ...(q.sectionId ? { sectionId: q.sectionId } : {}), AND: [sectionWhere(scope)] },
        },
        include: { studentEnrollment: { include: { student: { select: { id: true, firstName: true, lastName: true } }, class: { select: { className: true } }, section: { select: { sectionName: true } } } } },
        orderBy: [{ fromDate: "desc" }, { id: "desc" }],
        take: 300,
      }),
    [],
  );
  return sendSuccess(
    res,
    rows.map(({ studentEnrollment: e, ...a }) => ({
      ...familyView(a),
      enrollmentId: e.id,
      studentId: e.student.id,
      studentName: `${e.student.firstName} ${e.student.lastName}`.trim(),
      rollNumber: e.rollNumber,
      className: e.class.className,
      sectionName: e.section.sectionName,
      canAnswer: a.status === "WAITING" && !!answer && inScope(answer, e.classId, e.sectionId, e.academicYearId),
    })),
    "Absence requests",
  );
}

export async function schoolAnswer(req: Request, res: Response) {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const body = z
    .object({ allow: z.boolean(), answer: z.string().trim().max(500).optional() })
    .refine((b) => b.allow || (b.answer?.length ?? 0) >= 3, { message: "Write why, so the family understands", path: ["answer"] })
    .parse(req.body);
  const user = req.user!;
  const row = await prisma.absenceReport.findUnique({ where: { id }, include: { studentEnrollment: true } });
  if (!row) throw new AppError("Absence request not found", 404);
  const e = row.studentEnrollment;
  await assertSchoolAccess(user, row.schoolId);
  const scope = await resolveSectionScope(user, row.schoolId, ANSWER, e.academicYearId);
  if (!inScope(scope, e.classId, e.sectionId, e.academicYearId)) throw new AppError("Only the class teacher or the school office can answer this", 403);

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.absenceReport.updateMany({
      where: { id, status: "WAITING" },
      data: { status: body.allow ? "ALLOWED" : "REFUSED", answer: body.answer || null, answeredAt: new Date(), answeredByUserId: user.id },
    });
    if (!count) throw new AppError("This was already answered or taken back", 409);
    if (!body.allow) return;
    // Days already marked absent become leave. A locked register is not touched.
    const days = await tx.attendanceSession.findMany({
      where: { schoolId: row.schoolId, locked: false, attendanceDate: { gte: row.fromDate, lte: row.toDate }, attendanceRows: { some: { studentEnrollmentId: e.id, status: "ABSENT" } } },
      select: { id: true },
    });
    const ids = days.map((d) => d.id);
    await tx.attendanceRow.updateMany({ where: { attendanceSessionId: { in: ids }, studentEnrollmentId: e.id, status: "ABSENT" }, data: { status: "LEAVE" } });
    // A page that still shows the old marks must not write them back.
    await tx.attendanceSession.updateMany({ where: { id: { in: ids } }, data: { updatedAt: new Date() } });
  });

  await invalidateSchoolDashboards({ schoolId: row.schoolId, academicYearId: e.academicYearId });
  await notifyFamilies([e.studentId], row.schoolId, "ABSENCE_ANSWERED", (name) => ({
    title: body.allow ? `Leave allowed for ${name}: ${span(row.fromDate, row.toDate)}` : `Leave not allowed for ${name}: ${span(row.fromDate, row.toDate)}`,
    body: body.answer || "These days count as leave, not as absent.",
  }));
  await writeAuditLog({ action: body.allow ? "ABSENCE_ALLOWED" : "ABSENCE_REFUSED", entityType: "AbsenceReport", entityId: id, userId: user.id, organizationId: user.organizationId ?? undefined, metadata: { schoolId: row.schoolId, studentEnrollmentId: e.id } });
  return sendSuccess(res, { id }, body.allow ? "Leave allowed" : "Leave not allowed");
}
