import { z } from "zod";
import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requireAnyPermission,
  requireModule,
  sendSuccess,
  AppError,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { invalidateSchoolDashboards } from "../../infrastructure/cache";
import { SCOPES, assertInScope, resolveSectionScope, sectionWhere } from "../../common/sectionScope";

function utcDay(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

class AttendanceController {
  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const scope = await resolveSectionScope(
      req.user!,
      schoolId,
      SCOPES.attendanceRead,
      req.query.academicYearId ? Number(req.query.academicYearId) : null,
    );
    const data = await prisma.attendanceSession.findMany({
      where: {
        schoolId,
        ...sectionWhere(scope, { withYear: true }),
        ...(req.query.academicYearId
          ? { academicYearId: Number(req.query.academicYearId) }
          : {}),
        ...(req.query.classId ? { classId: Number(req.query.classId) } : {}),
        ...(req.query.sectionId ? { sectionId: Number(req.query.sectionId) } : {}),
        ...(req.query.attendanceDate
          ? { attendanceDate: utcDay(new Date(String(req.query.attendanceDate))) }
          : {}),
      },
      include: {
        class: true,
        section: true,
        attendanceRows: true,
      },
      orderBy: { attendanceDate: "desc" },
    });
    return sendSuccess(res, data, "Attendance sessions");
  };

  create = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        academicYearId: z.number().int().positive(),
        classId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        attendanceDate: z.coerce.date(),
        takenByTeacherId: z.number().int().positive().optional().nullable(),
        rows: z
          .array(
            z.object({
              studentEnrollmentId: z.number().int().positive(),
              status: z
                .enum(["PRESENT", "ABSENT", "LEAVE", "TARDY", "EARLY_OUT", "EXCUSED"])
                .default("PRESENT"),
              notes: z.string().optional(),
            }),
          )
          .default([]),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    // A teacher can only take attendance for a section they teach or class-teach.
    const scope = await resolveSectionScope(req.user!, body.schoolId, SCOPES.attendanceWrite, body.academicYearId);
    assertInScope(scope, body.classId, body.sectionId, body.academicYearId);
    const attendanceDate = utcDay(body.attendanceDate);

    if (body.rows.length) {
      const enrollmentIds = body.rows.map((r) => r.studentEnrollmentId);
      const enrollments = await prisma.studentEnrollment.findMany({
        where: {
          id: { in: enrollmentIds },
          schoolId: body.schoolId,
          academicYearId: body.academicYearId,
          classId: body.classId,
          sectionId: body.sectionId,
        },
        select: { id: true },
      });
      if (enrollments.length !== new Set(enrollmentIds).size) {
        throw new AppError("Attendance rows must belong to this class section", 400);
      }
    }

    const data = await prisma.$transaction(async (tx) => {
      const existing = await tx.attendanceSession.findFirst({
        where: {
          schoolId: body.schoolId,
          academicYearId: body.academicYearId,
          classId: body.classId,
          sectionId: body.sectionId,
          attendanceDate,
        },
      });
      if (existing?.locked) {
        throw new AppError("Attendance session is locked", 409);
      }
      const session = existing
        ? await tx.attendanceSession.update({
            where: { id: existing.id },
            data: {
              takenByTeacherId: body.takenByTeacherId ?? existing.takenByTeacherId,
              status: "PUBLISHED",
            },
          })
        : await tx.attendanceSession.create({
            data: {
              schoolId: body.schoolId,
              academicYearId: body.academicYearId,
              classId: body.classId,
              sectionId: body.sectionId,
              attendanceDate,
              takenByTeacherId: body.takenByTeacherId ?? null,
              status: "PUBLISHED",
            },
          });

      if (body.rows.length) {
        await tx.attendanceRow.deleteMany({ where: { attendanceSessionId: session.id } });
        await tx.attendanceRow.createMany({
          data: body.rows.map((r) => ({
            attendanceSessionId: session.id,
            studentEnrollmentId: r.studentEnrollmentId,
            status: r.status,
            notes: r.notes,
          })),
        });
      }
      return tx.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
        include: { attendanceRows: true },
      });
    });

    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
    });
    return sendSuccess(res, data, "Attendance saved");
  };

  get = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const session = await prisma.attendanceSession.findUnique({
      where: { id },
      include: {
        attendanceRows: {
          include: {
            studentEnrollment: { include: { student: true } },
          },
        },
        class: true,
        section: true,
      },
    });
    if (!session) throw new AppError("Attendance session not found", 404);
    await assertSchoolAccess(req.user!, session.schoolId);
    const scope = await resolveSectionScope(req.user!, session.schoolId, SCOPES.attendanceRead);
    assertInScope(scope, session.classId, session.sectionId, session.academicYearId);
    return sendSuccess(res, session, "Attendance session");
  };
}

const controller = new AttendanceController();
const router = Router();

router.get(
  "/",
  authenticate,
  requireAnyPermission("school.attendance.read", "school.attendance.read.assigned"),
  requireModule("ATTENDANCE"),
  asyncHandler(controller.list),
);
router.post(
  "/",
  authenticate,
  requireAnyPermission("school.attendance.manage", "school.attendance.manage.assigned"),
  requireModule("ATTENDANCE"),
  asyncHandler(controller.create),
);
router.get(
  "/:id",
  authenticate,
  requireAnyPermission("school.attendance.read", "school.attendance.read.assigned"),
  requireModule("ATTENDANCE"),
  asyncHandler(controller.get),
);

export const attendanceRoutes = router;
