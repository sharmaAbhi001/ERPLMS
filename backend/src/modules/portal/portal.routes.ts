import type { Request, Response } from "express";
import { Router } from "express";
import { asyncHandler, authenticate, sendSuccess, AppError } from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess, resolveOwnStudentIds } from "../../common/schoolAccess";

function resolvePortalSchoolId(user: { schoolId: number | null }, querySchoolId: unknown) {
  if (user.schoolId) return user.schoolId;
  const n = Number(querySchoolId);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError("schoolId required", 400);
  }
  return n;
}

class PortalController {
  home = async (req: Request, res: Response) => {
    const user = req.user!;
    const schoolId = resolvePortalSchoolId(user, req.query.schoolId);
    await assertSchoolAccess(user, schoolId);
    const academicYearId = user.academicYearId ?? (req.query.academicYearId ? Number(req.query.academicYearId) : undefined);

    if (user.roleCodes.includes("PARENT")) {
      const parent = await prisma.parent.findUnique({
        where: { userId: user.id },
        include: {
          parentStudents: {
            include: {
              student: {
                include: {
                  enrollments: {
                    where: academicYearId ? { academicYearId } : { status: "ACTIVE" },
                    include: { class: true, section: true },
                  },
                },
              },
            },
          },
        },
      });
      const children = parent?.parentStudents ?? [];
      const enrollmentIds = children.flatMap((c) => c.student.enrollments.map((e) => e.id));
      const studentIds = children.map((c) => c.student.id);
      const [dues, notices, results, boardResults] = await Promise.all([
        prisma.feeDue.findMany({ where: { studentEnrollmentId: { in: enrollmentIds } } }),
        prisma.notice.findMany({
          where: { schoolId, publishedAt: { not: null } },
          orderBy: { createdAt: "desc" },
          take: 8,
        }),
        prisma.examResult.findMany({
          where: {
            resultStatus: "PUBLISHED",
            submission: { studentEnrollmentId: { in: enrollmentIds } },
          },
          include: {
            submission: {
              include: { exam: { include: { term: true, class: true } }, examPaper: true },
            },
          },
        }),
        prisma.boardResult.findMany({
          where: { studentId: { in: studentIds }, publishedAt: { not: null } },
          orderBy: [{ examYear: "desc" }, { boardLevel: "desc" }],
        }),
      ]);
      return sendSuccess(
        res,
        { role: "PARENT", children, dues, notices, results, boardResults },
        "Parent portal",
      );
    }

    if (user.roleCodes.includes("STUDENT")) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
        include: {
          enrollments: {
            where: academicYearId ? { academicYearId } : { status: "ACTIVE" },
            include: { class: true, section: true },
          },
        },
      });
      const enrollment = student?.enrollments[0];
      const [timetable, dues, results, notices] = await Promise.all([
        enrollment
          ? prisma.timetable.findFirst({
              where: {
                schoolId: enrollment.schoolId,
                academicYearId: enrollment.academicYearId,
                classId: enrollment.classId,
                sectionId: enrollment.sectionId,
              },
              include: { entries: { include: { period: true, subject: true, teacher: true } } },
            })
          : null,
        enrollment ? prisma.feeDue.findMany({ where: { studentEnrollmentId: enrollment.id } }) : [],
        enrollment
          ? prisma.examResult.findMany({
              where: { resultStatus: "PUBLISHED", submission: { studentEnrollmentId: enrollment.id } },
              include: {
                submission: {
                  include: { exam: { include: { term: true, class: true } }, examPaper: true },
                },
              },
            })
          : [],
        prisma.notice.findMany({
          where: { schoolId, publishedAt: { not: null } },
          take: 8,
          orderBy: { createdAt: "desc" },
        }),
      ]);
      const boardResults = student
        ? await prisma.boardResult.findMany({
            where: { studentId: student.id, publishedAt: { not: null } },
            orderBy: [{ examYear: "desc" }, { boardLevel: "desc" }],
          })
        : [];
      return sendSuccess(
        res,
        { role: "STUDENT", student, enrollment, timetable, dues, results, notices, boardResults },
        "Student portal",
      );
    }

    return sendSuccess(res, { role: "STAFF" }, "Portal");
  };

  /**
   * Header metadata for the session workspace shell (school name, year label).
   *
   * Portal accounts cannot call `/api/academics/sessions/:id` -- that is a staff
   * surface. This serves the same few fields, but only for a year the caller is
   * actually enrolled in, or has a child enrolled in.
   */
  session = async (req: Request, res: Response) => {
    const user = req.user!;
    const academicYearId = Number(req.query.academicYearId);
    if (!Number.isInteger(academicYearId) || academicYearId <= 0) {
      throw new AppError("academicYearId required", 400);
    }
    const year = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
      include: { school: { select: { id: true, schoolName: true } } },
    });
    if (!year) throw new AppError("Academic year not found", 404);
    await assertSchoolAccess(user, year.schoolId);

    const ownStudentIds = await resolveOwnStudentIds(user, year.schoolId);
    if (ownStudentIds !== null) {
      const enrolled = ownStudentIds.length
        ? await prisma.studentEnrollment.findFirst({
            where: {
              academicYearId,
              schoolId: year.schoolId,
              studentId: { in: ownStudentIds },
            },
            select: { id: true },
          })
        : null;
      if (!enrolled) throw new AppError("Access denied", 403);
    }

    return sendSuccess(
      res,
      {
        academicYear: year.academicYear,
        status: year.status,
        school: { schoolName: year.school.schoolName },
      },
      "Session",
    );
  };
}

const c = new PortalController();
const router = Router();
router.get("/home", authenticate, asyncHandler(c.home));
router.get("/session", authenticate, asyncHandler(c.session));
export const portalRoutes = router;
