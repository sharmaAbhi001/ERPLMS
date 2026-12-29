import { z } from "zod";
import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireModule,
  sendSuccess,
  AppError,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheInvalidate,
  cacheKeys,
} from "../../infrastructure/cache";

class TimetableController {
  listPeriods = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await cacheGetOrSet(cacheKeys.periods(schoolId), CACHE_TTL.lookup, () =>
      prisma.period.findMany({
        where: { schoolId },
        orderBy: { periodNumber: "asc" },
      }),
    );
    return sendSuccess(res, data, "Periods");
  };

  createPeriod = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        periodName: z.string().min(1),
        periodNumber: z.number().int().positive(),
        startTime: z.coerce.date(),
        endTime: z.coerce.date(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const data = await prisma.period.create({ data: body });
    await cacheInvalidate(cacheKeys.periods(body.schoolId));
    return sendSuccess(res, data, "Period created", 201);
  };

  listTimetables = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.timetable.findMany({
      where: {
        schoolId,
        ...(req.query.academicYearId
          ? { academicYearId: Number(req.query.academicYearId) }
          : {}),
      },
      include: {
        class: true,
        section: true,
        entries: { include: { period: true, subject: true, teacher: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return sendSuccess(res, data, "Timetables");
  };

  createTimetable = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        academicYearId: z.number().int().positive(),
        classId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        termId: z.number().int().positive().optional().nullable(),
        timetableName: z.string().min(1),
        timetableCode: z.string().min(1),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const dup = await prisma.timetable.findFirst({
      where: {
        schoolId: body.schoolId,
        academicYearId: body.academicYearId,
        classId: body.classId,
        sectionId: body.sectionId,
        termId: body.termId ?? null,
      },
    });
    if (dup) throw new AppError("A timetable already exists for this class section", 409);
    const data = await prisma.timetable.create({
      data: {
        schoolId: body.schoolId,
        academicYearId: body.academicYearId,
        classId: body.classId,
        sectionId: body.sectionId,
        termId: body.termId ?? null,
        timetableName: body.timetableName,
        timetableCode: body.timetableCode.toUpperCase(),
      },
    });
    return sendSuccess(res, data, "Timetable created", 201);
  };

  addEntry = async (req: Request, res: Response) => {
    const body = z
      .object({
        timetableId: z.number().int().positive(),
        dayOfWeek: z.enum([
          "MONDAY",
          "TUESDAY",
          "WEDNESDAY",
          "THURSDAY",
          "FRIDAY",
          "SATURDAY",
          "SUNDAY",
        ]),
        periodId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        teacherId: z.number().int().positive(),
        roomNumber: z.string().optional(),
      })
      .parse(req.body);

    const tt = await prisma.timetable.findUnique({ where: { id: body.timetableId } });
    if (!tt) throw new AppError("Timetable not found", 404);
    await assertSchoolAccess(req.user!, tt.schoolId);

    // Basic clash check: teacher already has that period on that day in this school year
    const clash = await prisma.timetableEntry.findFirst({
      where: {
        dayOfWeek: body.dayOfWeek,
        periodId: body.periodId,
        teacherId: body.teacherId,
        timetable: {
          schoolId: tt.schoolId,
          academicYearId: tt.academicYearId,
          id: { not: tt.id },
        },
      },
    });
    if (clash) {
      throw new AppError("Teacher already assigned to another class in this period", 409);
    }

    const data = await prisma.timetableEntry.create({ data: body });
    return sendSuccess(res, data, "Timetable entry added", 201);
  };

  upsertEntry = async (req: Request, res: Response) => {
    const body = z
      .object({
        timetableId: z.number().int().positive(),
        dayOfWeek: z.enum([
          "MONDAY",
          "TUESDAY",
          "WEDNESDAY",
          "THURSDAY",
          "FRIDAY",
          "SATURDAY",
          "SUNDAY",
        ]),
        periodId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        teacherId: z.number().int().positive(),
        roomNumber: z.string().optional(),
      })
      .parse(req.body);
    const tt = await prisma.timetable.findUnique({ where: { id: body.timetableId } });
    if (!tt) throw new AppError("Timetable not found", 404);
    await assertSchoolAccess(req.user!, tt.schoolId);
    const clash = await prisma.timetableEntry.findFirst({
      where: {
        dayOfWeek: body.dayOfWeek,
        periodId: body.periodId,
        teacherId: body.teacherId,
        NOT: { timetableId: tt.id, dayOfWeek: body.dayOfWeek, periodId: body.periodId },
        timetable: { schoolId: tt.schoolId, academicYearId: tt.academicYearId },
      },
    });
    if (clash) throw new AppError("Teacher already assigned to another class in this period", 409);
    const data = await prisma.timetableEntry.upsert({
      where: {
        timetableId_dayOfWeek_periodId: {
          timetableId: body.timetableId,
          dayOfWeek: body.dayOfWeek,
          periodId: body.periodId,
        },
      },
      create: body,
      update: {
        subjectId: body.subjectId,
        teacherId: body.teacherId,
        roomNumber: body.roomNumber,
      },
    });
    return sendSuccess(res, data, "Slot saved");
  };

  deleteEntry = async (req: Request, res: Response) => {
    const id = Number(req.params.entryId);
    const entry = await prisma.timetableEntry.findUnique({
      where: { id },
      include: { timetable: true },
    });
    if (!entry) throw new AppError("Entry not found", 404);
    await assertSchoolAccess(req.user!, entry.timetable.schoolId);
    await prisma.timetableEntry.delete({ where: { id } });
    return sendSuccess(res, { ok: true }, "Entry removed");
  };
}

const controller = new TimetableController();
const router = Router();

router.get(
  "/periods",
  authenticate,
  requirePermission("school.timetable.read"),
  requireModule("TIMETABLE"),
  asyncHandler(controller.listPeriods),
);
router.post(
  "/periods",
  authenticate,
  requirePermission("school.timetable.manage"),
  requireModule("TIMETABLE"),
  asyncHandler(controller.createPeriod),
);
router.get(
  "/",
  authenticate,
  requirePermission("school.timetable.read"),
  requireModule("TIMETABLE"),
  asyncHandler(controller.listTimetables),
);
router.post(
  "/",
  authenticate,
  requirePermission("school.timetable.manage"),
  requireModule("TIMETABLE"),
  asyncHandler(controller.createTimetable),
);
router.post(
  "/entries",
  authenticate,
  requirePermission("school.timetable.manage"),
  requireModule("TIMETABLE"),
  asyncHandler(controller.addEntry),
);
router.put(
  "/entries",
  authenticate,
  requirePermission("school.timetable.manage"),
  requireModule("TIMETABLE"),
  asyncHandler(controller.upsertEntry),
);
router.delete(
  "/entries/:entryId",
  authenticate,
  requirePermission("school.timetable.manage"),
  requireModule("TIMETABLE"),
  asyncHandler(controller.deleteEntry),
);

export const timetableRoutes = router;
