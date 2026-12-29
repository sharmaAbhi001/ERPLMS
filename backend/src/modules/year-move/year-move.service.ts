import { z } from "zod";
import type { Prisma } from "../../generated/prisma";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { cacheInvalidate, cacheKeys, invalidateSchoolDashboards, invalidateStudentRoster } from "../../infrastructure/cache";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { classAndSection } from "../../common/class-name";
import { ifTableExists } from "../../common/optional-table";
import { assertSchoolAccess } from "../../common/schoolAccess";
import type { AuthUser } from "../../types/express";
import { academicsService } from "../academics/academics.service";
import { applyDiscountsOf } from "../fees/discounts";
import { buildDueSpecs } from "../fees/fees.service";
import { isoDay, pickYear, schoolToday } from "../org-reports/report-dates";
import { markMoved } from "./mark-moved";
import { classRank, nextClass, nextSection, nextYearName, sectionKey } from "./class-order";

/**
 * Moving a school to its next year happens in two steps. "Prepare" gives every child a place
 * in the next year while this year carries on untouched. "Start" makes the next year current.
 */
const MOVED = "Moved from enrollment #";
const id = z.number().int().positive();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const date = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const plusYear = (d: Date) => new Date(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()));

async function yearsOf(schoolId: number) {
  const years = await prisma.academicYear.findMany({ where: { schoolId }, orderBy: { startDate: "asc" }, include: { _count: { select: { studentEnrollments: true } } } });
  let from = pickYear(years, schoolToday());
  let to = from ? years.find((y) => y.startDate > from!.startDate && y.status !== "ARCHIVED") : undefined;
  // Some schools switch to the new year first and look for their students afterwards.
  if (from && !from._count.studentEnrollments) {
    const before = years.filter((y) => y.startDate < from!.startDate && y._count.studentEnrollments).pop();
    if (before) [from, to] = [before, from];
  }
  return { from, to: to ?? null };
}

export async function previewYearMove(user: AuthUser, schoolId: number) {
  await assertSchoolAccess(user, schoolId);
  const { from, to } = await yearsOf(schoolId);
  if (!from) throw new AppError("Add this school year first", 409);
  const [classes, enrollments, placed, dues, plansNow, plansNext] = await Promise.all([
    prisma.class.findMany({ where: { schoolId }, select: { id: true, className: true, sections: { select: { id: true, sectionName: true }, orderBy: { sectionName: "asc" } } } }),
    prisma.studentEnrollment.findMany({
      where: { schoolId, academicYearId: from.id, status: "ACTIVE" },
      select: { id: true, studentId: true, classId: true, sectionId: true, rollNumber: true, student: { select: { firstName: true, lastName: true } } },
    }),
    to ? prisma.studentEnrollment.findMany({ where: { schoolId, academicYearId: to.id }, select: { studentId: true, notes: true } }) : [],
    prisma.feeDue.aggregate({
      where: { schoolId, status: { in: ["PENDING", "PARTIALLY_PAID"] }, studentEnrollment: { academicYearId: from.id, status: "ACTIVE" } },
      _sum: { amountDue: true, amountPaid: true, concessionAmount: true },
    }),
    prisma.classFeeStructure.count({ where: { schoolId, academicYearId: from.id, isActive: true } }),
    to ? prisma.classFeeStructure.count({ where: { schoolId, academicYearId: to.id, isActive: true } }) : 0,
  ]);
  const placedIds = new Set(placed.map((p) => p.studentId));
  const ordered = [...classes].sort((a, b) => (classRank(a.className) ?? 99) - (classRank(b.className) ?? 99) || a.className.localeCompare(b.className, "en", { numeric: true }));
  const rows = ordered.flatMap((c) => {
    const target = nextClass(c, classes);
    const targetSections = typeof target === "number" ? classes.find((x) => x.id === target)!.sections : [];
    return c.sections.flatMap((s) => {
      const here = enrollments.filter((e) => e.sectionId === s.id);
      if (!here.length) return [];
      return [{
        classId: c.id,
        className: c.className,
        sectionId: s.id,
        sectionName: s.sectionName,
        leaves: target === "leaves",
        toClassId: typeof target === "number" ? target : null,
        toSectionId: nextSection(s.sectionName, targetSections),
        students: here
          .map((e) => ({ enrollmentId: e.id, name: `${e.student.firstName} ${e.student.lastName}`, rollNumber: e.rollNumber, placed: placedIds.has(e.studentId) }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }];
    });
  });
  const s = dues._sum;
  return {
    from: { id: from.id, name: from.academicYear, startDate: isoDay(from.startDate), endDate: isoDay(from.endDate) },
    to: to
      ? { id: to.id, name: to.academicYear, startDate: isoDay(to.startDate), endDate: isoDay(to.endDate), started: to.status === "ACTIVE" }
      : { id: null, name: nextYearName(from.academicYear), startDate: isoDay(plusYear(from.startDate)), endDate: isoDay(plusYear(from.endDate)), started: false },
    rows,
    classes: ordered.map((c) => ({ id: c.id, className: c.className, sections: c.sections })),
    students: enrollments.length,
    placed: enrollments.filter((e) => placedIds.has(e.studentId)).length,
    canUndo: Boolean(to && to.status === "DRAFT" && placed.some((p) => p.notes?.startsWith(MOVED))),
    unpaid: Math.max(0, Math.round((Number(s.amountDue ?? 0) - Number(s.amountPaid ?? 0) - Number(s.concessionAmount ?? 0)) * 100) / 100),
    feePlansNow: plansNow,
    feePlansNext: plansNext,
  };
}

const prepareSchema = z.object({
  schoolId: id,
  fromYearId: id,
  toYear: z.union([z.object({ id }), z.object({ name: z.string().trim().min(4).max(40), startDate: day, endDate: day })]),
  moves: z.array(z.object({ sectionId: id, leaves: z.boolean(), toClassId: id.nullable(), toSectionId: id.nullable() })).min(1).max(1000),
  /** Children who repeat the class: they keep their class and section. */
  stayBack: z.array(id).max(5000).default([]),
  copyFees: z.boolean(),
  feeIncreasePercent: z.number().min(0).max(100).default(0),
  copyTeachers: z.boolean(),
  newRollNumbers: z.boolean().default(false),
});

export async function prepareYearMove(user: AuthUser, input: unknown) {
  const body = prepareSchema.parse(input);
  const { schoolId } = body;
  const school = await assertSchoolAccess(user, schoolId);
  if (body.copyFees && !user.isSuperAdmin && !user.permissions.includes("school.fees.manage")) {
    throw new AppError("You cannot copy the fee plans. Ask someone who manages fees, or leave that choice off.", 403);
  }
  const from = await prisma.academicYear.findFirst({ where: { id: body.fromYearId, schoolId } });
  if (!from) throw new AppError("School year not found", 404);

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`year_move:${schoolId}`}))`;
    const to = await targetYear(tx, schoolId, from, body.toYear);

    const classes = await tx.class.findMany({ where: { schoolId }, select: { id: true, className: true, classCode: true, sections: { select: { id: true, sectionName: true } } } });
    const classOfSection = new Map(classes.flatMap((c) => c.sections.map((s) => [s.id, { cls: c, section: s }] as const)));
    const move = new Map(body.moves.map((m) => [m.sectionId, m]));
    for (const m of body.moves) {
      if (!classOfSection.has(m.sectionId)) throw new AppError("Section not found in this school", 404);
      if (m.leaves) continue;
      const t = m.toSectionId ? classOfSection.get(m.toSectionId) : undefined;
      if (!t || t.cls.id !== m.toClassId) {
        const here = classOfSection.get(m.sectionId)!;
        throw new AppError(`Choose next year's class and section for ${classAndSection(here.cls.className, here.section.sectionName)}`, 400);
      }
    }

    const [source, existing] = await Promise.all([
      tx.studentEnrollment.findMany({
        where: { schoolId, academicYearId: from.id, status: "ACTIVE", sectionId: { in: [...move.keys()] } },
        select: { id: true, studentId: true, classId: true, sectionId: true, rollNumber: true, student: { select: { firstName: true, lastName: true } } },
      }),
      tx.studentEnrollment.findMany({ where: { schoolId, academicYearId: to.id }, select: { studentId: true, rollNumber: true } }),
    ]);
    const already = new Set(existing.map((e) => e.studentId));
    const rolls = new Set(existing.map((e) => e.rollNumber));
    const stay = new Set(body.stayBack);
    const nextNumber = new Map<string, number>();
    const rollFor = (old: string, prefix: string) => {
      let n = body.newRollNumbers ? (nextNumber.get(prefix) ?? 0) + 1 : 1;
      let roll = body.newRollNumbers ? `${prefix}-${String(n).padStart(2, "0")}` : old;
      while (rolls.has(roll)) {
        n += 1;
        roll = body.newRollNumbers ? `${prefix}-${String(n).padStart(2, "0")}` : `${old}-${n}`;
      }
      nextNumber.set(prefix, n);
      rolls.add(roll);
      return roll;
    };

    let leaving = 0;
    let repeating = 0;
    const rows: Prisma.StudentEnrollmentCreateManyInput[] = [];
    source.sort((a, b) => `${a.student.firstName} ${a.student.lastName}`.localeCompare(`${b.student.firstName} ${b.student.lastName}`));
    for (const e of source) {
      if (already.has(e.studentId)) continue;
      const m = move.get(e.sectionId)!;
      const repeats = stay.has(e.id);
      if (!repeats && m.leaves) {
        leaving += 1;
        continue;
      }
      const target = classOfSection.get(repeats ? e.sectionId : m.toSectionId!)!;
      if (repeats) repeating += 1;
      rows.push({
        schoolId,
        studentId: e.studentId,
        academicYearId: to.id,
        classId: target.cls.id,
        sectionId: target.section.id,
        rollNumber: rollFor(e.rollNumber, `${target.cls.classCode}-${sectionKey(target.section.sectionName)}`),
        admissionDate: to.startDate,
        status: "ACTIVE",
        notes: `${MOVED}${e.id}`,
      });
    }
    await tx.studentEnrollment.createMany({ data: rows });

    if (body.copyFees) await copyFeePlans(tx, schoolId, from.id, to.id, body.feeIncreasePercent);
    if (body.copyTeachers) await copyTeachers(tx, schoolId, from.id, to.id);

    const created = await tx.studentEnrollment.findMany({ where: { schoolId, academicYearId: to.id, studentId: { in: rows.map((r) => r.studentId) } }, select: { id: true, studentId: true, classId: true } });
    await giveFees(tx, schoolId, to, created);
    if (to.status === "ACTIVE") await markMoved(tx, schoolId, to.id);
    return { to, created, leaving, repeating, source };
  }, { timeout: 120_000, maxWait: 10_000 });

  await carryDiscounts(user.id, result.source, result.created);
  await writeAuditLog({
    action: "YEAR_MOVE_PREPARED",
    entityType: "AcademicYear",
    entityId: result.to.id,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId, academicYear: result.to.academicYear, count: result.created.length, repeating: result.repeating, leaving: result.leaving },
  });
  await refresh(schoolId, [from.id, result.to.id]);
  return { yearId: result.to.id, yearName: result.to.academicYear, moved: result.created.length - result.repeating, repeating: result.repeating, leaving: result.leaving };
}

async function targetYear(tx: Prisma.TransactionClient, schoolId: number, from: { startDate: Date; endDate: Date }, want: z.infer<typeof prepareSchema>["toYear"]) {
  if ("id" in want) {
    const to = await tx.academicYear.findFirst({ where: { id: want.id, schoolId } });
    if (!to || to.startDate <= from.startDate || to.status === "ARCHIVED") throw new AppError("Choose a school year that comes after this one", 400);
    return to;
  }
  const [startDate, endDate] = [date(want.startDate), date(want.endDate)];
  if (endDate <= startDate) throw new AppError("The year must end after it starts", 400);
  if (startDate <= from.startDate) throw new AppError("The next year must start after this one", 400);
  if (await tx.academicYear.findFirst({ where: { schoolId, OR: [{ academicYear: want.name }, { academicYearCode: want.name.toUpperCase() }] } })) throw new AppError(`${want.name} already exists`, 409);
  return tx.academicYear.create({ data: { schoolId, academicYear: want.name, academicYearCode: want.name.toUpperCase(), startDate, endDate, status: "DRAFT" } });
}

async function copyFeePlans(tx: Prisma.TransactionClient, schoolId: number, fromYearId: number, toYearId: number, percent: number) {
  const [plans, have] = await Promise.all([
    tx.classFeeStructure.findMany({ where: { schoolId, academicYearId: fromYearId, isActive: true }, include: { lines: true } }),
    tx.classFeeStructure.findMany({ where: { schoolId, academicYearId: toYearId }, select: { classId: true } }),
  ]);
  const done = new Set(have.map((h) => h.classId));
  for (const p of plans) {
    if (done.has(p.classId)) continue;
    await tx.classFeeStructure.create({
      data: {
        schoolId, academicYearId: toYearId, classId: p.classId, name: p.name,
        lines: {
          create: p.lines.map((l) => ({
            feeLineType: l.feeLineType, label: l.label, frequency: l.frequency, priority: l.priority,
            // An increase is rounded to the rupee; an unchanged fee is copied exactly.
            amount: percent ? Math.round(Number(l.amount) * (1 + percent / 100)) : l.amount,
          })),
        },
      },
    });
  }
}

async function copyTeachers(tx: Prisma.TransactionClient, schoolId: number, fromYearId: number, toYearId: number) {
  const where = { schoolId, academicYearId: fromYearId };
  const at = { schoolId, academicYearId: toYearId };
  const [heads, subjects, classes] = await Promise.all([
    tx.classTeacherAssignment.findMany({ where }),
    tx.teacherSubjectAssignment.findMany({ where }),
    tx.teacherClassAssignment.findMany({ where }),
  ]);
  await tx.classTeacherAssignment.createMany({ skipDuplicates: true, data: heads.map(({ teacherId, classId, sectionId }) => ({ teacherId, classId, sectionId, ...at })) });
  await tx.teacherSubjectAssignment.createMany({ skipDuplicates: true, data: subjects.map(({ teacherId, subjectId, classId, sectionId }) => ({ teacherId, subjectId, classId, sectionId, ...at })) });
  await tx.teacherClassAssignment.createMany({ skipDuplicates: true, data: classes.map(({ teacherId, classId, sectionId }) => ({ teacherId, classId, sectionId, ...at })) });
}

async function giveFees(tx: Prisma.TransactionClient, schoolId: number, year: { id: number; startDate: Date; endDate: Date }, enrollments: Array<{ id: number; classId: number }>) {
  const plans = await tx.classFeeStructure.findMany({ where: { schoolId, academicYearId: year.id, isActive: true }, include: { lines: true } });
  const planOf = new Map(plans.filter((p) => p.lines.length).map((p) => [p.classId, p]));
  const withPlan = enrollments.flatMap((e) => (planOf.has(e.classId) ? [{ e, plan: planOf.get(e.classId)! }] : []));
  await tx.studentFeeAssignment.createMany({ skipDuplicates: true, data: withPlan.map(({ e, plan }) => ({ schoolId, studentEnrollmentId: e.id, classFeeStructureId: plan.id })) });
  const dues = withPlan.flatMap(({ e, plan }) => buildDueSpecs({ schoolId, studentEnrollmentId: e.id, lines: plan.lines, startDate: year.startDate, endDate: year.endDate, admissionDate: year.startDate }));
  for (let i = 0; i < dues.length; i += 2000) await tx.feeDue.createMany({ data: dues.slice(i, i + 2000), skipDuplicates: true });
}

async function carryDiscounts(userId: number, source: Array<{ id: number; studentId: number }>, created: Array<{ id: number; studentId: number }>) {
  const newId = new Map(created.map((c) => [c.studentId, c.id]));
  const oldToNew = new Map(source.flatMap((s) => (newId.has(s.studentId) ? [[s.id, newId.get(s.studentId)!] as const] : [])));
  const grants = await ifTableExists(() => prisma.studentDiscount.findMany({ where: { studentEnrollmentId: { in: [...oldToNew.keys()] }, rule: { isActive: true } } }), []);
  if (!grants.length) return;
  await prisma.studentDiscount.createMany({ skipDuplicates: true, data: grants.map((g) => ({ discountRuleId: g.discountRuleId, studentEnrollmentId: oldToNew.get(g.studentEnrollmentId)!, grantedByUserId: userId })) });
  for (const e of new Set(grants.map((g) => oldToNew.get(g.studentEnrollmentId)!))) await applyDiscountsOf(e);
}

/** Takes the prepared places back. Only possible while nothing has happened in the new year. */
export async function undoYearMove(user: AuthUser, input: unknown) {
  const body = z.object({ schoolId: id, yearId: id }).parse(input);
  const school = await assertSchoolAccess(user, body.schoolId);
  const removed = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`year_move:${body.schoolId}`}))`;
    const year = await tx.academicYear.findFirst({ where: { id: body.yearId, schoolId: body.schoolId } });
    if (!year) throw new AppError("School year not found", 404);
    if (year.status !== "DRAFT") throw new AppError("This year has started, so the move can no longer be undone", 409);
    const where = { schoolId: body.schoolId, academicYearId: year.id, notes: { startsWith: MOVED } };
    const used = await tx.studentEnrollment.count({
      where: { ...where, OR: [{ feePayments: { some: {} } }, { onlinePayments: { some: { status: "PAID" } } }, { attendanceRows: { some: {} } }, { feeConcessions: { some: {} } }, { examSubmissions: { some: {} } }, { libraryIssues: { some: {} } }] },
    });
    if (used) throw new AppError(`${used} students already have payments or records in ${year.academicYear}, so the move cannot be undone`, 409);
    return { year, count: (await tx.studentEnrollment.deleteMany({ where })).count };
  }, { timeout: 60_000 });
  await writeAuditLog({
    action: "YEAR_MOVE_UNDONE",
    entityType: "AcademicYear",
    entityId: body.yearId,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId: body.schoolId, academicYear: removed.year.academicYear, count: removed.count },
  });
  await refresh(body.schoolId, [body.yearId]);
  return { removed: removed.count };
}

export async function startNewYear(user: AuthUser, input: unknown) {
  const body = z.object({ schoolId: id, yearId: id, leavingClassIds: z.array(id).max(200).default([]) }).parse(input);
  const school = await assertSchoolAccess(user, body.schoolId);
  const { from, to } = await yearsOf(body.schoolId);
  if (!from || !to || to.id !== body.yearId) throw new AppError("Prepare the next year first", 409);
  if (!(await prisma.studentEnrollment.count({ where: { academicYearId: to.id } }))) throw new AppError("No student has a class in the new year yet", 409);
  await academicsService.updateSessionStatus(user, to.id, "ACTIVE");
  const left = await prisma.studentEnrollment.updateMany({
    where: { schoolId: body.schoolId, academicYearId: from.id, status: "ACTIVE", classId: { in: body.leavingClassIds }, student: { enrollments: { none: { academicYearId: to.id } } } },
    data: { status: "GRADUATED" },
  });
  const [without, count] = await Promise.all([
    prisma.studentEnrollment.count({ where: { schoolId: body.schoolId, academicYearId: from.id, status: "ACTIVE" } }),
    prisma.studentEnrollment.count({ where: { schoolId: body.schoolId, academicYearId: to.id, status: "ACTIVE" } }),
  ]);
  await writeAuditLog({
    action: "YEAR_STARTED",
    entityType: "AcademicYear",
    entityId: to.id,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId: body.schoolId, academicYear: to.academicYear, count, leaving: left.count },
  });
  await refresh(body.schoolId, [from.id, to.id]);
  return { yearName: to.academicYear, students: count, finished: left.count, withoutPlace: without };
}

async function refresh(schoolId: number, yearIds: number[]) {
  for (const academicYearId of yearIds) {
    await invalidateStudentRoster(schoolId, academicYearId);
    await invalidateSchoolDashboards({ schoolId, academicYearId });
  }
  await cacheInvalidate(cacheKeys.classes(schoolId), cacheKeys.sessions(schoolId), ...yearIds.flatMap((y) => [cacheKeys.feeStructures(schoolId, y), cacheKeys.session(y)]));
}
