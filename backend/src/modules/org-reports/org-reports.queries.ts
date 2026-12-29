import { Prisma } from "../../generated/prisma";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { addDays, startOfNextMonth } from "./report-dates";

/** Grouped figures: one query covers every school, however many there are. */
const ids = (list: number[]) => Prisma.join(list.length ? list : [-1]);

export async function studentsBySchool(yearIds: number[]) {
  const rows = await prisma.studentEnrollment.groupBy({
    by: ["schoolId"],
    where: { academicYearId: { in: yearIds }, status: "ACTIVE" },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.schoolId, r._count._all]));
}

export async function studentsByClass(yearId: number) {
  return prisma.$queryRaw<Array<{ className: string; students: number }>>(Prisma.sql`
    SELECT c."className", COUNT(*)::int AS students
    FROM "StudentEnrollment" e
    JOIN "Class" c ON c.id = e."classId"
    WHERE e."academicYearId" = ${yearId} AND e.status = 'ACTIVE'
    GROUP BY c."className"`);
}

export async function teachersBySchool(schoolIds: number[]) {
  const rows = await prisma.teacher.groupBy({
    by: ["schoolId"],
    where: { schoolId: { in: schoolIds }, user: { isActive: true } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.schoolId, r._count._all]));
}

/** Sections that have students, i.e. the ones expected to be marked each day. */
export async function sectionsBySchool(yearIds: number[]) {
  const rows = await prisma.$queryRaw<Array<{ schoolId: number; sections: number }>>(Prisma.sql`
    SELECT "schoolId", COUNT(DISTINCT "sectionId")::int AS sections
    FROM "StudentEnrollment"
    WHERE "academicYearId" IN (${ids(yearIds)}) AND status = 'ACTIVE'
    GROUP BY "schoolId"`);
  return new Map(rows.map((r) => [r.schoolId, r.sections]));
}

export type AttendanceDay = {
  schoolId: number; day: Date; marked: number; attended: number; total: number;
  absent: number; onLeave: number; late: number;
};

/**
 * Each school's latest marked day in the last week. Late and early-out students were in
 * school, so they count as attended; absent, leave and excused do not.
 */
export async function latestAttendance(yearIds: number[], upTo: Date) {
  const rows = await prisma.$queryRaw<AttendanceDay[]>(Prisma.sql`
    WITH marked AS (
      SELECT s.id, s."schoolId", s."sectionId", s."attendanceDate" AS day
      FROM "AttendanceSession" s
      WHERE s."academicYearId" IN (${ids(yearIds)})
        AND s.status <> 'CANCELLED'
        AND s."attendanceDate" >= ${addDays(upTo, -6)}
        AND s."attendanceDate" < ${addDays(upTo, 1)}
        AND EXISTS (SELECT 1 FROM "AttendanceRow" r WHERE r."attendanceSessionId" = s.id)
    ), latest AS (
      SELECT "schoolId", MAX(day) AS day FROM marked GROUP BY "schoolId"
    )
    SELECT m."schoolId", m.day,
      COUNT(DISTINCT m."sectionId")::int AS marked,
      COUNT(*) FILTER (WHERE r.status IN ('PRESENT', 'TARDY', 'EARLY_OUT'))::int AS attended,
      COUNT(*) FILTER (WHERE r.status = 'ABSENT')::int AS absent,
      COUNT(*) FILTER (WHERE r.status IN ('LEAVE', 'EXCUSED'))::int AS "onLeave",
      COUNT(*) FILTER (WHERE r.status = 'TARDY')::int AS late,
      COUNT(*)::int AS total
    FROM marked m
    JOIN latest l ON l."schoolId" = m."schoolId" AND l.day = m.day
    JOIN "AttendanceRow" r ON r."attendanceSessionId" = m.id
    GROUP BY m."schoolId", m.day`);
  return new Map(rows.map((r) => [r.schoolId, r]));
}

/** Every marked day in the last three weeks, newest first. The caller keeps the days it needs. */
export async function attendanceByDay(yearIds: number[], upTo: Date) {
  return prisma.$queryRaw<Array<{ day: Date; marked: number; attended: number; total: number }>>(Prisma.sql`
    SELECT s."attendanceDate" AS day,
      COUNT(DISTINCT s."sectionId")::int AS marked,
      COUNT(*) FILTER (WHERE r.status IN ('PRESENT', 'TARDY', 'EARLY_OUT'))::int AS attended,
      COUNT(*)::int AS total
    FROM "AttendanceSession" s
    JOIN "AttendanceRow" r ON r."attendanceSessionId" = s.id
    WHERE s."academicYearId" IN (${ids(yearIds)})
      AND s.status <> 'CANCELLED'
      AND s."attendanceDate" >= ${addDays(upTo, -20)}
      AND s."attendanceDate" < ${addDays(upTo, 1)}
    GROUP BY s."attendanceDate"
    ORDER BY s."attendanceDate" DESC`);
}

export type FeeAge = { schoolId: number; monthsLate: number | null; amount: number; students: number };

/**
 * Unpaid fees by how many months ago they were due (3 means three or more). The row with
 * `monthsLate` null is the school's total, because one student can owe for several months.
 */
export async function unpaidByAge(yearIds: number[], upTo: Date) {
  return prisma.$queryRaw<FeeAge[]>(Prisma.sql`
    WITH unpaid AS (
      SELECT d."schoolId", d."studentEnrollmentId",
        GREATEST(d."amountDue" - d."concessionAmount", 0) - LEAST(d."amountPaid", GREATEST(d."amountDue" - d."concessionAmount", 0)) AS amount,
        LEAST(3,
          (EXTRACT(YEAR FROM ${upTo}::timestamp) - EXTRACT(YEAR FROM d."dueDate")) * 12
          + EXTRACT(MONTH FROM ${upTo}::timestamp) - EXTRACT(MONTH FROM d."dueDate"))::int AS late
      FROM "FeeDue" d
      JOIN "StudentEnrollment" e ON e.id = d."studentEnrollmentId"
      WHERE e."academicYearId" IN (${ids(yearIds)})
        AND d.status <> 'CANCELLED'
        AND d."dueDate" < ${startOfNextMonth(upTo)}
    )
    SELECT "schoolId", late AS "monthsLate", SUM(amount)::float8 AS amount,
      COUNT(DISTINCT "studentEnrollmentId")::int AS students
    FROM unpaid
    WHERE amount > 0
    GROUP BY GROUPING SETS (("schoolId", late), ("schoolId"))`);
}

export type FeeMonth = {
  schoolId: number;
  month: string;
  due: number;
  collected: number;
  /** The part whose due date has already arrived. */
  dueSoFar: number;
  collectedSoFar: number;
};

/** Fees by the month they are due, up to the end of the report month, after concessions. */
export async function feesByMonth(yearIds: number[], upTo: Date) {
  return prisma.$queryRaw<FeeMonth[]>(Prisma.sql`
    WITH dues AS (
      SELECT d."schoolId", d."dueDate",
        GREATEST(d."amountDue" - d."concessionAmount", 0) AS net,
        LEAST(d."amountPaid", GREATEST(d."amountDue" - d."concessionAmount", 0)) AS paid
      FROM "FeeDue" d
      JOIN "StudentEnrollment" e ON e.id = d."studentEnrollmentId"
      WHERE e."academicYearId" IN (${ids(yearIds)})
        AND d.status <> 'CANCELLED'
        AND d."dueDate" < ${startOfNextMonth(upTo)}
    )
    SELECT "schoolId", to_char("dueDate", 'YYYY-MM') AS month,
      SUM(net)::float8 AS due,
      SUM(paid)::float8 AS collected,
      COALESCE(SUM(net) FILTER (WHERE "dueDate" < ${addDays(upTo, 1)}), 0)::float8 AS "dueSoFar",
      COALESCE(SUM(paid) FILTER (WHERE "dueDate" < ${addDays(upTo, 1)}), 0)::float8 AS "collectedSoFar"
    FROM dues
    GROUP BY "schoolId", month
    ORDER BY month`);
}

/** Marks expected and entered for papers already held. Later admissions are not expected. */
export async function marksBySchool(yearIds: number[], upTo: Date) {
  const rows = await prisma.$queryRaw<Array<{ schoolId: number; expected: number; entered: number }>>(Prisma.sql`
    SELECT x."schoolId",
      COUNT(*)::int AS expected,
      COUNT(res.id)::int AS entered
    FROM "ExamPaper" p
    JOIN "Exam" x ON x.id = p."examId"
    JOIN "StudentEnrollment" e
      ON e."academicYearId" = x."academicYearId" AND e."classId" = x."classId"
      AND e.status = 'ACTIVE' AND e."admissionDate" <= p."paperDate"
    LEFT JOIN "ExamSubmission" sub ON sub."examPaperId" = p.id AND sub."studentEnrollmentId" = e.id
    LEFT JOIN "ExamResult" res ON res."submissionId" = sub.id AND res."resultStatus" IN ('GRADED', 'PUBLISHED')
    WHERE x."academicYearId" IN (${ids(yearIds)})
      AND x."examStatus" = 'PUBLISHED'
      AND p."paperStatus" <> 'CANCELLED'
      AND p."paperDate" < ${upTo}
    GROUP BY x."schoolId"`);
  return new Map(rows.map((r) => [r.schoolId, r]));
}

export type SubjectMarks = {
  schoolId: number; subject: string; expected: number; entered: number; published: number; passed: number;
  /** Added-up percentages, so averages stay right when subjects or schools are combined. */
  pctSum: number;
};

/** The same papers and students as `marksBySchool`, with how they scored. */
export async function marksBySubject(yearIds: number[], upTo: Date) {
  return prisma.$queryRaw<SubjectMarks[]>(Prisma.sql`
    SELECT x."schoolId", TRIM(p."paperName") AS subject,
      COUNT(*)::int AS expected,
      COUNT(res.id)::int AS entered,
      COUNT(*) FILTER (WHERE res."resultStatus" = 'PUBLISHED')::int AS published,
      COUNT(*) FILTER (WHERE res."obtainedMarks" >= p."passingMarks")::int AS passed,
      COALESCE(SUM(res.percentage), 0)::float8 AS "pctSum"
    FROM "ExamPaper" p
    JOIN "Exam" x ON x.id = p."examId"
    JOIN "StudentEnrollment" e
      ON e."academicYearId" = x."academicYearId" AND e."classId" = x."classId"
      AND e.status = 'ACTIVE' AND e."admissionDate" <= p."paperDate"
    LEFT JOIN "ExamSubmission" sub ON sub."examPaperId" = p.id AND sub."studentEnrollmentId" = e.id
    LEFT JOIN "ExamResult" res ON res."submissionId" = sub.id AND res."resultStatus" IN ('GRADED', 'PUBLISHED')
    WHERE x."academicYearId" IN (${ids(yearIds)})
      AND x."examStatus" = 'PUBLISHED'
      AND p."paperStatus" <> 'CANCELLED'
      AND p."paperDate" < ${upTo}
    GROUP BY x."schoolId", TRIM(p."paperName")`);
}

/** Working staff who are not teachers. Adding a teacher makes a staff record too, so skip those. */
export async function otherStaffBySchool(organizationId: number) {
  const rows = await prisma.staff.groupBy({
    by: ["schoolId"],
    where: { user: { organizationId, isActive: true, teacher: null } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.schoolId, r._count._all]));
}
