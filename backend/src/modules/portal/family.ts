import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, sendSuccess } from "../../common";
import { ifTableExists } from "../../common/optional-table";
import { assertSchoolAccess, resolveOwnStudentIds } from "../../common/schoolAccess";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { schoolToday } from "../org-reports/report-dates";

/**
 * What a student, or a parent for one child, sees in their portal. Each call names one
 * student and is refused unless that student is the caller or the caller's child.
 */
const query = z.object({ studentId: z.coerce.number().int().positive(), academicYearId: z.coerce.number().int().positive() });
const CAME = ["PRESENT", "TARDY", "EARLY_OUT"];
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function ownEnrollment(req: Request) {
  const user = req.user!;
  const q = query.parse(req.query);
  if (!user.schoolId) throw new AppError("Access denied", 403);
  await assertSchoolAccess(user, user.schoolId);
  const own = await resolveOwnStudentIds(user, user.schoolId);
  if (!own?.includes(q.studentId)) throw new AppError("Access denied", 403);
  return prisma.studentEnrollment.findFirst({ where: { studentId: q.studentId, academicYearId: q.academicYearId, schoolId: user.schoolId } });
}

async function attendanceOf(enrollmentId: number) {
  const rows = await prisma.attendanceRow.findMany({
    where: { studentEnrollmentId: enrollmentId, attendanceSession: { status: "PUBLISHED" } },
    select: { status: true, attendanceSession: { select: { attendanceDate: true } } },
    orderBy: { attendanceSession: { attendanceDate: "asc" } },
  });
  const days = rows.map((r) => ({ date: iso(r.attendanceSession.attendanceDate), status: r.status }));
  const count = (...s: string[]) => days.filter((d) => s.includes(d.status)).length;
  const came = count(...CAME);
  return {
    days,
    marked: days.length,
    came,
    absent: count("ABSENT"),
    late: count("TARDY"),
    leave: count("LEAVE", "EXCUSED"),
    percent: days.length ? Math.round((came / days.length) * 100) : null,
  };
}

/** Homework and quizzes of the courses this student is in. Quiz answers are never sent. */
async function learningOf(enrollmentId: number) {
  const mine = { where: { studentEnrollmentId: enrollmentId } };
  const rows = await prisma.lmsEnrollment.findMany({
    where: { studentEnrollmentId: enrollmentId, status: "ACTIVE", course: { status: "PUBLISHED" } },
    include: {
      progress: { select: { lessonId: true, completedAt: true } },
      course: {
        include: {
          modules: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { lessons: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } },
          assignments: { orderBy: { id: "asc" }, include: { submissions: mine } },
          quizzes: { orderBy: { id: "asc" }, include: { attempts: { ...mine, orderBy: { id: "desc" } } } },
        },
      },
    },
    orderBy: { id: "asc" },
  });
  return rows.map(({ course, progress }) => {
    const done = new Set(progress.filter((p) => p.completedAt).map((p) => p.lessonId));
    return {
      id: course.id,
      title: course.title,
      parts: course.modules.map((m) => ({
        id: m.id,
        title: m.title,
        lessons: m.lessons.map((l) => ({ id: l.id, title: l.title, content: l.content, link: /^https?:\/\//i.test(l.resourceUrl ?? "") ? l.resourceUrl : null, done: done.has(l.id) })),
      })),
      homework: course.assignments.map((a) => {
        const s = a.submissions[0];
        return {
          id: a.id,
          title: a.title,
          instructions: a.instructions,
          dueDate: a.dueAt ? iso(a.dueAt) : null,
          maxMarks: a.maxMarks,
          answer: s?.content ?? null,
          state: !s ? ("TODO" as const) : s.status === "GRADED" ? ("MARKED" as const) : ("HANDED_IN" as const),
          marks: s?.status === "GRADED" && s.marks != null ? Number(s.marks) : null,
        };
      }),
      quizzes: course.quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        questions: (q.questions as Array<{ prompt: string; options: string[] }>).map((x) => ({ prompt: x.prompt, options: x.options })),
        tries: q.attempts.length,
        best: q.attempts.length ? Math.max(...q.attempts.map((x) => Number(x.score))) : null,
        outOf: (q.questions as unknown[]).length,
      })),
    };
  });
}

export async function attendance(req: Request, res: Response) {
  const e = await ownEnrollment(req);
  return sendSuccess(res, e ? await attendanceOf(e.id) : null, "Attendance");
}

export async function learning(req: Request, res: Response) {
  const e = await ownEnrollment(req);
  return sendSuccess(res, { enrollmentId: e?.id ?? null, courses: e ? await learningOf(e.id) : [] }, "Learning");
}

export async function day(req: Request, res: Response) {
  const e = await ownEnrollment(req);
  if (!e) return sendSuccess(res, null, "Today");
  const start = schoolToday();
  const today = iso(start);
  const year = { schoolId: e.schoolId, academicYearId: e.academicYearId };
  const [att, courses, dues, events, exams, notices, last] = await Promise.all([
    attendanceOf(e.id),
    learningOf(e.id),
    prisma.feeDue.findMany({ where: { studentEnrollmentId: e.id, status: { not: "CANCELLED" } }, select: { amountDue: true, amountPaid: true, concessionAmount: true, dueDate: true } }),
    ifTableExists(() => prisma.calendarEvent.findMany({ where: { ...year, endDate: { gte: start } }, orderBy: { startDate: "asc" }, take: 4 }), []),
    prisma.exam.findMany({ where: { ...year, classId: e.classId, examDate: { gte: start } }, select: { id: true, examName: true, examDate: true }, orderBy: { examDate: "asc" }, take: 4 }),
    prisma.notice.findMany({ where: { schoolId: e.schoolId, publishedAt: { not: null }, AND: [{ OR: [{ classId: null }, { classId: e.classId }] }, { OR: [{ sectionId: null }, { sectionId: e.sectionId }] }] }, select: { id: true, title: true, publishedAt: true }, orderBy: { publishedAt: "desc" }, take: 3 }),
    prisma.examResult.findFirst({ where: { resultStatus: "PUBLISHED", submission: { studentEnrollmentId: e.id } }, orderBy: { updatedAt: "desc" }, select: { submission: { select: { exam: { select: { id: true, examName: true } } } } } }),
  ]);

  const open = dues
    .map((d) => ({ left: Math.max(0, Number(d.amountDue) - Number(d.amountPaid) - Number(d.concessionAmount)), date: iso(d.dueDate) }))
    .filter((d) => d.left > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const sum = (list: typeof open) => Math.round(list.reduce((t, d) => t + d.left, 0) * 100) / 100;
  const next = open.find((d) => d.date >= today);
  const todo = courses
    .flatMap((c) => c.homework.filter((h) => h.state === "TODO").map((h) => ({ id: h.id, title: h.title, course: c.title, dueDate: h.dueDate })))
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  const holiday = events.find((x) => x.type === "HOLIDAY" && iso(x.startDate) <= today && iso(x.endDate) >= today);

  return sendSuccess(
    res,
    {
      today,
      holiday: holiday?.title ?? (start.getUTCDay() === 0 ? "SUNDAY" : null),
      status: att.days.find((d) => d.date === today)?.status ?? null,
      attendance: { marked: att.marked, came: att.came, percent: att.percent },
      fees: {
        open: sum(open),
        overdue: sum(open.filter((d) => d.date < today)),
        next: next ? { date: next.date, amount: sum(open.filter((d) => d.date === next.date)) } : null,
      },
      homework: { todo: todo.length, late: todo.filter((h) => h.dueDate && h.dueDate < today).length, next: todo[0] ?? null },
      dates: [
        ...events.map((x) => ({ id: `e${x.id}`, title: x.title, type: x.type as string, startDate: iso(x.startDate), endDate: iso(x.endDate) })),
        ...exams.map((x) => ({ id: `x${x.id}`, title: x.examName, type: "EXAM", startDate: iso(x.examDate), endDate: iso(x.examDate) })),
      ].sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 4),
      notices,
      lastExam: last?.submission.exam.examName ?? null,
    },
    "Today",
  );
}
