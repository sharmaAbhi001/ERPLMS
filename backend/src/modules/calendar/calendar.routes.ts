import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import { AppError, asyncHandler, authenticate, requireModule, requirePermission, sendSuccess } from "../../common";
import { ifTableExists } from "../../common/optional-table";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { prisma } from "../../infrastructure/prisma/prisma.client";

/** A day without a time, kept at midnight UTC so it never moves to the day before. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date").transform((s) => new Date(`${s}T00:00:00.000Z`));
const fields = z.object({
  title: z.string().trim().min(1, "Write a title").max(120),
  type: z.enum(["HOLIDAY", "EXAM", "MEETING", "EVENT"]),
  startDate: day,
  endDate: day,
  note: z.string().trim().max(500).optional().nullable(),
});
const createSchema = fields.extend({ schoolId: z.number().int().positive(), academicYearId: z.number().int().positive() });

async function assertInsideYear(schoolId: number, academicYearId: number, start: Date, end: Date) {
  const year = await prisma.academicYear.findFirst({ where: { id: academicYearId, schoolId } });
  if (!year) throw new AppError("Academic year not found", 404);
  if (end < start) throw new AppError("The last day is before the first day", 400);
  const day = 86_400_000;
  if (start.getTime() < year.startDate.getTime() - day || end.getTime() > year.endDate.getTime() + day) {
    throw new AppError(`Choose dates inside ${year.academicYear}`, 400);
  }
}

class CalendarController {
  /** Dates the school added, plus each exam that is already planned. Everyone in the school may read it. */
  list = async (req: Request, res: Response) => {
    const q = z.object({ schoolId: z.coerce.number().int().positive(), academicYearId: z.coerce.number().int().positive() }).parse(req.query);
    await assertSchoolAccess(req.user!, q.schoolId);
    const where = { schoolId: q.schoolId, academicYearId: q.academicYearId };
    const [events, exams] = await Promise.all([
      ifTableExists(() => prisma.calendarEvent.findMany({ where, orderBy: [{ startDate: "asc" }, { id: "asc" }] }), []),
      prisma.exam.findMany({ where, select: { id: true, examName: true, examDate: true, class: { select: { className: true } } } }),
    ]);
    const byNameAndDay = new Map<string, { id: string; title: string; day: string; classes: string[] }>();
    for (const e of exams) {
      const d = e.examDate.toISOString().slice(0, 10);
      const key = `${e.examName}|${d}`;
      const row = byNameAndDay.get(key) ?? { id: `exam-${e.id}`, title: e.examName, day: d, classes: [] };
      row.classes.push(e.class.className);
      byNameAndDay.set(key, row);
    }
    const items = [
      ...events.map((e) => ({ id: String(e.id), title: e.title, type: e.type, startDate: e.startDate.toISOString().slice(0, 10), endDate: e.endDate.toISOString().slice(0, 10), note: e.note, fixed: false })),
      ...[...byNameAndDay.values()].map((e) => ({ id: e.id, title: e.title, type: "EXAM", startDate: e.day, endDate: e.day, note: e.classes.join(", "), fixed: true })),
    ].sort((a, b) => a.startDate.localeCompare(b.startDate));
    return sendSuccess(res, items, "Calendar");
  };

  create = async (req: Request, res: Response) => {
    const body = createSchema.parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    await assertInsideYear(body.schoolId, body.academicYearId, body.startDate, body.endDate);
    const data = await prisma.calendarEvent.create({ data: { ...body, note: body.note || null, createdByUserId: req.user!.id } });
    return sendSuccess(res, data, "Added to the calendar", 201);
  };

  private async own(req: Request) {
    const event = await prisma.calendarEvent.findUnique({ where: { id: z.coerce.number().int().positive().parse(req.params.id) } });
    if (!event) throw new AppError("This date is no longer in the calendar", 404);
    await assertSchoolAccess(req.user!, event.schoolId);
    return event;
  }

  update = async (req: Request, res: Response) => {
    const event = await this.own(req);
    const body = fields.parse(req.body);
    await assertInsideYear(event.schoolId, event.academicYearId, body.startDate, body.endDate);
    const data = await prisma.calendarEvent.update({ where: { id: event.id }, data: { ...body, note: body.note || null } });
    return sendSuccess(res, data, "Calendar updated");
  };

  remove = async (req: Request, res: Response) => {
    const event = await this.own(req);
    await prisma.calendarEvent.delete({ where: { id: event.id } });
    return sendSuccess(res, { id: event.id }, "Removed from the calendar");
  };
}

const c = new CalendarController();
const router = Router();
const manage = [authenticate, requirePermission("school.academics.manage"), requireModule("ACADEMICS")] as const;
router.get("/", authenticate, asyncHandler(c.list));
router.post("/", ...manage, asyncHandler(c.create));
router.patch("/:id", ...manage, asyncHandler(c.update));
router.delete("/:id", ...manage, asyncHandler(c.remove));

export const calendarRoutes = router;
