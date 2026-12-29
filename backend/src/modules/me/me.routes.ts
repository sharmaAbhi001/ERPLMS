import { classAndSection } from "../../common/class-name";
import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import {
  asyncHandler,
  authenticate,
  emitDomainEvent,
  notifyUsers,
  plainDay,
  requireModule,
  sendSuccess,
  usersWithPermission,
  AppError,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess, resolveOwnStudentIds } from "../../common/schoolAccess";
import { loanInclude, presentLoan } from "../library/library.routes";
import { payslipInclude, presentEmployee, presentPayslip } from "../hr/hr.routes";

/**
 * Self-service for every signed-in person: what is *mine* — my timetable, my
 * payslips, my leave, my library books. Nothing here takes a permission code; each
 * handler resolves the caller's own records (student / guardian / teacher / staff /
 * employee) and returns only those, so no one can ask for anyone else's.
 */

function schoolOf(req: Request) {
  const id = req.user!.schoolId ?? Number(req.query.schoolId ?? req.body?.schoolId);
  if (!Number.isInteger(id) || id <= 0) throw new AppError("schoolId required", 400);
  return id;
}

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;

async function ownEmployee(req: Request) {
  const schoolId = schoolOf(req);
  await assertSchoolAccess(req.user!, schoolId);
  const emp = await prisma.hrEmployee.findFirst({ where: { userId: req.user!.id, schoolId } });
  return { schoolId, emp };
}

class MeController {
  /**
   * Who am I in this school, and which academic year should my portal open in?
   * Students/parents: the year of their (child's) latest active enrollment.
   * Staff: the year in their token, else the school's current year.
   */
  context = async (req: Request, res: Response) => {
    const user = req.user!;
    const schoolId = schoolOf(req);
    await assertSchoolAccess(user, schoolId);
    const [school, teacher, staff, employee, ownStudents] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, schoolName: true } }),
      prisma.teacher.findFirst({ where: { userId: user.id, schoolId }, select: { id: true, firstName: true, lastName: true, designation: true } }),
      prisma.staff.findFirst({ where: { userId: user.id, schoolId }, select: { id: true, firstName: true, lastName: true, designation: true } }),
      prisma.hrEmployee.findFirst({ where: { userId: user.id, schoolId }, select: { id: true, employeeCode: true } }),
      resolveOwnStudentIds(user, schoolId),
    ]);

    let academicYearId: number | null = null;
    let children: Array<{ studentId: number; name: string; className: string | null; enrollmentId: number | null }> = [];
    if (ownStudents?.length) {
      const enrollments = await prisma.studentEnrollment.findMany({
        where: { studentId: { in: ownStudents }, schoolId },
        include: {
          student: { select: { id: true, firstName: true, lastName: true } },
          class: { select: { className: true } },
          section: { select: { sectionName: true } },
          academicYear: { select: { id: true, isCurrent: true } },
        },
        orderBy: [{ academicYear: { startDate: "desc" } }, { id: "desc" }],
      });
      const preferred =
        // The current year first: the year in the token stays behind when a new year starts.
        enrollments.find((e) => e.academicYear.isCurrent) ||
        (user.academicYearId && enrollments.find((e) => e.academicYearId === user.academicYearId)) ||
        enrollments.find((e) => e.status === "ACTIVE") ||
        enrollments[0];
      academicYearId = preferred?.academicYearId ?? null;
      children = ownStudents.map((sid) => {
        const e = enrollments.find((x) => x.studentId === sid && x.academicYearId === academicYearId) ??
          enrollments.find((x) => x.studentId === sid);
        return {
          studentId: sid,
          name: e ? `${e.student.firstName} ${e.student.lastName}` : `Student ${sid}`,
          className: e ? classAndSection(e.class.className, e.section.sectionName) : null,
          enrollmentId: e?.academicYearId === academicYearId ? e.id : null,
        };
      });
    } else {
      const year =
        (user.academicYearId &&
          (await prisma.academicYear.findFirst({ where: { id: user.academicYearId, schoolId } }))) ||
        (await prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true } })) ||
        (await prisma.academicYear.findFirst({ where: { schoolId, status: "ACTIVE" }, orderBy: { startDate: "desc" } })) ||
        (await prisma.academicYear.findFirst({ where: { schoolId }, orderBy: { startDate: "desc" } }));
      academicYearId = year?.id ?? null;
    }
    const year = academicYearId
      ? await prisma.academicYear.findUnique({ where: { id: academicYearId }, select: { id: true, academicYear: true, status: true } })
      : null;
    const person = teacher ?? staff;
    return sendSuccess(
      res,
      {
        school,
        academicYear: year,
        kind: user.roleCodes.includes("PARENT") ? "parent" : user.roleCodes.includes("STUDENT") ? "student" : teacher ? "teacher" : "staff",
        displayName: person ? `${person.firstName} ${person.lastName}` : children[0]?.name ?? null,
        designation: person?.designation ?? null,
        isTeacher: !!teacher,
        employeeId: employee?.id ?? null,
        children,
      },
      "Context",
    );
  };

  /**
   * Weekly timetable.
   * - student: their section's timetable
   * - parent: a child's section (?studentId, defaults to the first child)
   * - teacher: every period they teach, across sections
   */
  timetable = async (req: Request, res: Response) => {
    const user = req.user!;
    const schoolId = schoolOf(req);
    await assertSchoolAccess(user, schoolId);
    const academicYearId = Number(req.query.academicYearId) || user.academicYearId || undefined;

    const periods = await prisma.period.findMany({
      where: { schoolId },
      orderBy: { periodNumber: "asc" },
      select: { id: true, periodName: true, periodNumber: true, startTime: true, endTime: true },
    });

    const teacher = await prisma.teacher.findFirst({ where: { userId: user.id, schoolId } });
    const ownStudents = teacher ? null : await resolveOwnStudentIds(user, schoolId);

    if (ownStudents && ownStudents.length) {
      const wanted = Number(req.query.studentId) || ownStudents[0];
      if (!ownStudents.includes(wanted)) throw new AppError("Access denied", 403);
      const enrollment = await prisma.studentEnrollment.findFirst({
        where: {
          studentId: wanted,
          schoolId,
          ...(academicYearId ? { academicYearId } : { status: "ACTIVE" }),
        },
        include: {
          class: { select: { className: true } },
          section: { select: { sectionName: true } },
          student: { select: { firstName: true, lastName: true } },
        },
        orderBy: { id: "desc" },
      });
      if (!enrollment) {
        return sendSuccess(res, { kind: "section", title: null, periods, days: DAYS, entries: [] }, "Timetable");
      }
      const timetable = await prisma.timetable.findFirst({
        where: {
          schoolId,
          academicYearId: enrollment.academicYearId,
          classId: enrollment.classId,
          sectionId: enrollment.sectionId,
          status: { not: "ARCHIVED" },
        },
        orderBy: { updatedAt: "desc" },
        include: {
          entries: {
            include: {
              subject: { select: { id: true, subjectName: true, subjectCode: true } },
              teacher: { select: { firstName: true, lastName: true } },
            },
          },
        },
      });
      return sendSuccess(
        res,
        {
          kind: "section",
          title: classAndSection(enrollment.class.className, enrollment.section.sectionName),
          student: { id: wanted, name: `${enrollment.student.firstName} ${enrollment.student.lastName}` },
          periods,
          days: DAYS,
          entries: (timetable?.entries ?? []).map((e) => ({
            id: e.id,
            dayOfWeek: e.dayOfWeek,
            periodId: e.periodId,
            roomNumber: e.roomNumber,
            subject: e.subject,
            teacherName: `${e.teacher.firstName} ${e.teacher.lastName}`,
          })),
        },
        "Timetable",
      );
    }

    if (teacher) {
      const entries = await prisma.timetableEntry.findMany({
        where: {
          teacherId: teacher.id,
          timetable: {
            schoolId,
            status: { not: "ARCHIVED" },
            ...(academicYearId ? { academicYearId } : {}),
          },
        },
        include: {
          subject: { select: { id: true, subjectName: true, subjectCode: true } },
          timetable: {
            select: { class: { select: { className: true } }, section: { select: { sectionName: true } } },
          },
        },
      });
      return sendSuccess(
        res,
        {
          kind: "teacher",
          title: `${teacher.firstName} ${teacher.lastName}`,
          periods,
          days: DAYS,
          entries: entries.map((e) => ({
            id: e.id,
            dayOfWeek: e.dayOfWeek,
            periodId: e.periodId,
            roomNumber: e.roomNumber,
            subject: e.subject,
            sectionName: classAndSection(e.timetable.class.className, e.timetable.section.sectionName),
          })),
        },
        "Timetable",
      );
    }

    return sendSuccess(res, { kind: "none", title: null, periods, days: DAYS, entries: [] }, "Timetable");
  };

  /** HR profile of the caller (salary structure, bank, PF ids) plus leave. */
  employee = async (req: Request, res: Response) => {
    const { emp } = await ownEmployee(req);
    if (!emp) return sendSuccess(res, null, "No HR record");
    const leaves = await prisma.hrLeaveRequest.findMany({
      where: { employeeId: emp.id },
      orderBy: { startDate: "desc" },
    });
    return sendSuccess(res, { ...presentEmployee({ ...emp, leaveRequests: leaves }), leaveRequests: leaves }, "Me");
  };

  payslips = async (req: Request, res: Response) => {
    const { emp } = await ownEmployee(req);
    if (!emp) return sendSuccess(res, [], "Payslips");
    const items = await prisma.payrollItem.findMany({
      where: { employeeId: emp.id, payrollRun: { status: { in: ["FINALIZED", "PAID"] } } },
      include: payslipInclude,
      orderBy: { payrollRun: { periodKey: "desc" } },
    });
    return sendSuccess(res, items.map(presentPayslip), "Payslips");
  };

  payslip = async (req: Request, res: Response) => {
    const { emp } = await ownEmployee(req);
    const item = emp
      ? await prisma.payrollItem.findFirst({
          where: {
            id: Number(req.params.id),
            employeeId: emp.id,
            payrollRun: { status: { in: ["FINALIZED", "PAID"] } },
          },
          include: payslipInclude,
        })
      : null;
    if (!item) throw new AppError("Payslip not found", 404);
    return sendSuccess(res, presentPayslip(item), "Payslip");
  };

  leave = async (req: Request, res: Response) => {
    const { emp } = await ownEmployee(req);
    if (!emp) return sendSuccess(res, [], "Leave");
    const data = await prisma.hrLeaveRequest.findMany({
      where: { employeeId: emp.id },
      orderBy: { startDate: "desc" },
    });
    return sendSuccess(res, data, "Leave");
  };

  requestLeave = async (req: Request, res: Response) => {
    const body = z
      .object({
        startDate: z.coerce.date(),
        endDate: z.coerce.date(),
        leaveType: z.enum(["CASUAL", "SICK", "EARNED", "UNPAID", "MATERNITY", "OTHER"]).default("CASUAL"),
        reason: z.string().max(500).optional(),
      })
      .parse(req.body);
    if (body.endDate < body.startDate) throw new AppError("End date is before start date", 400);
    const { emp } = await ownEmployee(req);
    if (!emp) throw new AppError("You do not have an HR record yet. Ask the office to add you.", 404);
    const data = await prisma.hrLeaveRequest.create({ data: { ...body, employeeId: emp.id, status: "PENDING" } });
    const approvers = await usersWithPermission(emp.schoolId, "school.hr.manage");
    await notifyUsers(
      approvers.filter((id) => id !== req.user!.id),
      emp.schoolId,
      "LEAVE_REQUESTED",
      {
        title: `${emp.firstName} ${emp.lastName} asked for leave`,
        body: `${plainDay(body.startDate)} to ${plainDay(body.endDate)}. Approve or reject it in HR.`,
      },
    );
    await emitDomainEvent({
      eventType: "LeaveRequested",
      schoolId: emp.schoolId,
      actorId: req.user!.id,
      entityType: "HrLeaveRequest",
      entityId: data.id,
    });
    return sendSuccess(res, data, "Leave requested", 201);
  };

  cancelLeave = async (req: Request, res: Response) => {
    const { emp } = await ownEmployee(req);
    const leave = emp
      ? await prisma.hrLeaveRequest.findFirst({ where: { id: Number(req.params.id), employeeId: emp.id } })
      : null;
    if (!leave) throw new AppError("Leave not found", 404);
    if (leave.status !== "PENDING") throw new AppError("Only a pending request can be withdrawn", 409);
    await prisma.hrLeaveRequest.delete({ where: { id: leave.id } });
    return sendSuccess(res, { id: leave.id }, "Withdrawn");
  };

  /** Books I (or my children) have borrowed. */
  library = async (req: Request, res: Response) => {
    const user = req.user!;
    const schoolId = schoolOf(req);
    await assertSchoolAccess(user, schoolId);
    const ownStudents = await resolveOwnStudentIds(user, schoolId);
    const or: Array<Record<string, unknown>> = [{ borrowerUserId: user.id }];
    if (ownStudents?.length) {
      or.push({ studentEnrollment: { studentId: { in: ownStudents } } });
    }
    const loans = await prisma.libraryIssue.findMany({
      where: { item: { schoolId }, OR: or },
      include: loanInclude,
      orderBy: [{ returnedAt: { sort: "desc", nulls: "first" } }, { dueAt: "asc" }],
      take: 100,
    });
    const settings = await prisma.librarySettings.findUnique({ where: { schoolId } });
    return sendSuccess(res, { loans: loans.map(presentLoan), settings }, "My books");
  };

  /**
   * Published school circulars, for anyone who belongs to the school (office staff,
   * teachers, students, parents). Drafts stay with communication managers via /notices.
   */
  notices = async (req: Request, res: Response) => {
    const schoolId = schoolOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const academicYearId = Number(req.query.academicYearId) || req.user!.academicYearId || null;
    // A notice for one class or section goes only to the families in it. Staff see them all.
    const own = await resolveOwnStudentIds(req.user!, schoolId);
    const places = own ? await prisma.studentEnrollment.findMany({ where: { studentId: { in: own }, schoolId, status: "ACTIVE", ...(academicYearId ? { academicYearId } : {}) }, select: { classId: true, sectionId: true } }) : null;
    const data = await prisma.notice.findMany({
      where: {
        schoolId,
        publishedAt: { not: null },
        AND: [
          ...(academicYearId ? [{ OR: [{ academicYearId }, { academicYearId: null }] }] : []),
          ...(places ? [{ OR: [{ classId: null, sectionId: null }, ...places.flatMap((p) => [{ classId: p.classId, sectionId: null }, { sectionId: p.sectionId }])] }] : []),
        ],
      },
      select: { id: true, title: true, body: true, publishedAt: true, createdAt: true },
      orderBy: { publishedAt: "desc" },
      take: 100,
    });
    return sendSuccess(res, data, "Notices");
  };

}

const c = new MeController();
const router = Router();
router.get("/context", authenticate, asyncHandler(c.context));
router.get("/notices", authenticate, requireModule("COMMUNICATION"), asyncHandler(c.notices));
router.get("/timetable", authenticate, requireModule("TIMETABLE"), asyncHandler(c.timetable));
router.get("/employee", authenticate, requireModule("HR"), asyncHandler(c.employee));
router.get("/leave", authenticate, requireModule("HR"), asyncHandler(c.leave));
router.post("/leave", authenticate, requireModule("HR"), asyncHandler(c.requestLeave));
router.delete("/leave/:id", authenticate, requireModule("HR"), asyncHandler(c.cancelLeave));
router.get("/payslips", authenticate, requireModule("PAYROLL"), asyncHandler(c.payslips));
router.get("/payslips/:id", authenticate, requireModule("PAYROLL"), asyncHandler(c.payslip));
router.get("/library", authenticate, requireModule("LIBRARY"), asyncHandler(c.library));

export const meRoutes = router;
