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
  emitDomainEvent,
  notifyFamilies,
  plainDay,
  SafeResend,
  saveOnce,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { invalidateSchoolDashboards } from "../../infrastructure/cache";
import { schoolAnswer, schoolList } from "./absence";
import { SCOPES, assertInScope, resolveSectionScope, sectionWhere } from "../../common/sectionScope";

function utcDay(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Older registers are usually being filled in late; families should not get a burst of old news. */
const TELL_FAMILIES_WITHIN_DAYS = 3;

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
        /** `updatedAt` of the register this page was showing, or null when there was none. */
        basedOn: z.string().datetime().nullable().optional(),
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

    const studentOf = new Map<number, number>();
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
        select: { id: true, studentId: true },
      });
      if (enrollments.length !== new Set(enrollmentIds).size) {
        throw new AppError("Attendance rows must belong to this class section", 400);
      }
      for (const e of enrollments) studentOf.set(e.id, e.studentId);
    }

    let absentBefore = new Set<number>();
    const safe = SafeResend.from(req, "ATTENDANCE", body);
    const save = () => prisma.$transaction(async (tx) => {
      await safe?.claim(tx);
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
      // A register kept on a device may be old. It must not wipe out what someone else saved since.
      if (existing && body.basedOn !== undefined && existing.updatedAt.toISOString() !== body.basedOn) {
        const last = await tx.idempotencyKey.findFirst({ where: { action: "ATTENDANCE", resultId: existing.id }, orderBy: { id: "desc" } });
        const mineIsLast = last?.userId === req.user!.id && last.createdAt >= new Date(existing.updatedAt.getTime() - 5000);
        if (!mineIsLast) throw new AppError("Someone else changed this attendance after you opened it", 409, { reason: "CHANGED" });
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
        const before = await tx.attendanceRow.findMany({
          where: { attendanceSessionId: session.id, status: "ABSENT" },
          select: { studentEnrollmentId: true },
        });
        absentBefore = new Set(before.map((r) => r.studentEnrollmentId));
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
      await safe?.finish(tx, session.id);
      return tx.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
        include: { attendanceRows: true },
      });
    });
    const { value: data, fresh } = await saveOnce(safe, save, (id) =>
      prisma.attendanceSession.findUniqueOrThrow({ where: { id }, include: { attendanceRows: true } }),
    );
    if (!fresh) return sendSuccess(res, data, "Attendance was already saved");

    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
    });

    // Saving the same register twice must not tell a family twice.
    const newlyAbsent = body.rows.filter((r) => r.status === "ABSENT" && !absentBefore.has(r.studentEnrollmentId));
    const corrected = body.rows.filter((r) => r.status !== "ABSENT" && absentBefore.has(r.studentEnrollmentId));
    const ageDays = (utcDay(new Date()).getTime() - attendanceDate.getTime()) / 86_400_000;
    if (ageDays <= TELL_FAMILIES_WITHIN_DAYS) {
      const day = plainDay(attendanceDate);
      const students = (rows: typeof body.rows) => rows.map((r) => studentOf.get(r.studentEnrollmentId)!);
      await notifyFamilies(students(newlyAbsent), body.schoolId, "ABSENT", (name) => ({
        title: `${name} was absent on ${day}`,
        body: "If this looks wrong, please contact the class teacher.",
      }));
      await notifyFamilies(students(corrected), body.schoolId, "ATTENDANCE_CORRECTED", (name) => ({
        title: `${name}'s attendance for ${day} was corrected`,
        body: "The earlier absent mark was removed.",
      }));
    }
    await emitDomainEvent({
      eventType: "AttendanceTaken",
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
      actorId: req.user!.id,
      entityType: "AttendanceSession",
      entityId: data.id,
      metadata: { students: body.rows.length, newlyAbsent: newlyAbsent.length },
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
  "/absences",
  authenticate,
  requireAnyPermission("school.attendance.read", "school.attendance.read.assigned"),
  requireModule("ATTENDANCE"),
  asyncHandler(schoolList),
);
router.post(
  "/absences/:id/answer",
  authenticate,
  requireAnyPermission("school.attendance.manage", "school.attendance.manage.assigned"),
  requireModule("ATTENDANCE"),
  asyncHandler(schoolAnswer),
);
router.get(
  "/:id",
  authenticate,
  requireAnyPermission("school.attendance.read", "school.attendance.read.assigned"),
  requireModule("ATTENDANCE"),
  asyncHandler(controller.get),
);

export const attendanceRoutes = router;
