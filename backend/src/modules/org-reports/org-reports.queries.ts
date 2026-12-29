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

export type AttendanceDay = { schoolId: number; day: Date; marked: number; attended: number; total: number };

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
      COUNT(*)::int AS total
    FROM marked m
    JOIN latest l ON l."schoolId" = m."schoolId" AND l.day = m.day
    JOIN "AttendanceRow" r ON r."attendanceSessionId" = m.id
    GROUP BY m."schoolId", m.day`);
  return new Map(rows.map((r) => [r.schoolId, r]));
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
