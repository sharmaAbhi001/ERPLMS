import { z } from "zod";
import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireModule,
  requireAnyPermission,
  sendSuccess,
  AppError,
  emitDomainEvent,
  notifyFamilies,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import {
  assertSchoolAccess,
  assertStudentReadable,
  assertStaffActor,
  resolveOwnStudentIds,
  parseId,
} from "../../common/schoolAccess";
import {
  SCOPES,
  assertInScope,
  hasWideAccess,
  inScope,
  resolveSectionScope,
  type SectionScope,
} from "../../common/sectionScope";
import { isPortalActor } from "../../common/rbac";

/** Exams belong to a class (all sections); a teacher reaches it through any section. */
function examWhere(scope: SectionScope) {
  if (scope.all) return {};
  if (!scope.sections.length) return { id: { in: [] as number[] } };
  return {
    OR: scope.sections.map((s) => ({ classId: s.classId, academicYearId: s.academicYearId })),
  };
}

function assertExamInScope(scope: SectionScope, exam: { classId: number; academicYearId: number }) {
  assertInScope(scope, exam.classId, null, exam.academicYearId);
}

class ExamsController {
  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const yearId = req.query.academicYearId ? Number(req.query.academicYearId) : null;
    const scope = await resolveSectionScope(req.user!, schoolId, SCOPES.examsRead, yearId);
    const data = await prisma.exam.findMany({
      where: {
        schoolId,
        ...examWhere(scope),
        ...(req.query.academicYearId
          ? { academicYearId: Number(req.query.academicYearId) }
          : {}),
      },
      include: {
        class: true,
        term: true,
        examPapers: true,
      },
      orderBy: { examDate: "desc" },
    });
    return sendSuccess(res, data, "Exams");
  };

  create = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        academicYearId: z.number().int().positive(),
        classId: z.number().int().positive(),
        termId: z.number().int().positive().optional().nullable(),
        examName: z.string().min(1),
        examCode: z.string().min(1),
        examDescription: z.string().optional(),
        examDate: z.coerce.date(),
        examTime: z.coerce.date().optional(),
        examMode: z.enum(["ONLINE", "OFFLINE"]).optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const scope = await resolveSectionScope(req.user!, body.schoolId, SCOPES.examsWrite, body.academicYearId);
    assertInScope(scope, body.classId, null, body.academicYearId);
    const examTime = body.examTime ?? body.examDate;
    const data = await prisma.exam.create({
      data: {
        schoolId: body.schoolId,
        academicYearId: body.academicYearId,
        classId: body.classId,
        termId: body.termId ?? null,
        examName: body.examName,
        examCode: body.examCode.toUpperCase(),
        examDescription: body.examDescription,
        examDate: body.examDate,
        examTime,
        examMode: body.examMode ?? "OFFLINE",
      },
    });
    return sendSuccess(res, data, "Exam created", 201);
  };

  createPaper = async (req: Request, res: Response) => {
    const body = z
      .object({
        examId: z.number().int().positive(),
        paperName: z.string().min(1),
        paperCode: z.string().min(1),
        paperDescription: z.string().optional(),
        paperDate: z.coerce.date(),
        paperTime: z.coerce.date().optional(),
        paperDuration: z.number().int().positive(),
        totalMarks: z.number().int().positive(),
        passingMarks: z.number().int().nonnegative(),
        startTime: z.coerce.date().optional(),
        endTime: z.coerce.date().optional(),
      })
      .parse(req.body);

    if (body.passingMarks > body.totalMarks) {
      throw new AppError("Passing marks cannot exceed total marks", 400);
    }

    const exam = await prisma.exam.findUnique({ where: { id: body.examId } });
    if (!exam) throw new AppError("Exam not found", 404);
    await assertSchoolAccess(req.user!, exam.schoolId);
    assertExamInScope(await resolveSectionScope(req.user!, exam.schoolId, SCOPES.examsWrite), exam);

    const paperTime = body.paperTime ?? body.paperDate;
    const startTime = body.startTime ?? paperTime;
    const endTime =
      body.endTime ??
      new Date(startTime.getTime() + body.paperDuration * 60 * 1000);

    const data = await prisma.examPaper.create({
      data: {
        examId: body.examId,
        paperName: body.paperName,
        paperCode: body.paperCode.toUpperCase(),
        paperDescription: body.paperDescription,
        paperDate: body.paperDate,
        paperTime,
        paperDuration: body.paperDuration,
        totalMarks: body.totalMarks,
        passingMarks: body.passingMarks,
        startTime,
        endTime,
      },
    });
    return sendSuccess(res, data, "Exam paper created", 201);
  };

  getPaper = async (req: Request, res: Response) => {
    const id = Number(req.params.paperId);
    const paper = await prisma.examPaper.findUnique({
      where: { id },
      include: {
        exam: true,
        submissions: { include: { examResult: true, studentEnrollment: { include: { student: true } } } },
      },
    });
    if (!paper) throw new AppError("Paper not found", 404);
    await assertSchoolAccess(req.user!, paper.exam.schoolId);
    const scope = await resolveSectionScope(req.user!, paper.exam.schoolId, SCOPES.examsRead);
    assertExamInScope(scope, paper.exam);
    if (!scope.all) {
      // Same exam, other sections: a section teacher sees only their own students.
      paper.submissions = paper.submissions.filter((sub) =>
        inScope(scope, sub.studentEnrollment.classId, sub.studentEnrollment.sectionId, sub.studentEnrollment.academicYearId),
      );
    }
    return sendSuccess(res, paper, "Exam paper");
  };

  bulkMarks = async (req: Request, res: Response) => {
    const body = z
      .object({
        examPaperId: z.number().int().positive(),
        marks: z.array(
          z.object({
            studentEnrollmentId: z.number().int().positive(),
            obtainedMarks: z.coerce.number().nonnegative(),
            remarks: z.string().optional(),
          }),
        ),
      })
      .parse(req.body);
    const paper = await prisma.examPaper.findUnique({ where: { id: body.examPaperId }, include: { exam: true } });
    if (!paper) throw new AppError("Paper not found", 404);
    await assertSchoolAccess(req.user!, paper.exam.schoolId);

    const enrollmentIds = body.marks.map((m) => m.studentEnrollmentId);
    const enrollments = await prisma.studentEnrollment.findMany({
      where: {
        id: { in: enrollmentIds },
        schoolId: paper.exam.schoolId,
        classId: paper.exam.classId,
        academicYearId: paper.exam.academicYearId,
      },
      select: { id: true, classId: true, sectionId: true, academicYearId: true },
    });
    if (enrollments.length !== new Set(enrollmentIds).size) {
      throw new AppError("Marks must belong to students in this exam class", 400);
    }
    const scope = await resolveSectionScope(req.user!, paper.exam.schoolId, SCOPES.examsWrite);
    assertExamInScope(scope, paper.exam);
    for (const e of enrollments) assertInScope(scope, e.classId, e.sectionId, e.academicYearId);
    for (const row of body.marks) {
      if (row.obtainedMarks > paper.totalMarks) {
        throw new AppError("Obtained marks cannot exceed total marks", 400);
      }
    }

    const results = [];
    for (const row of body.marks) {
      const submission = await prisma.examSubmission.upsert({
        where: {
          studentEnrollmentId_examPaperId_examId: {
            studentEnrollmentId: row.studentEnrollmentId,
            examPaperId: paper.id,
            examId: paper.examId,
          },
        },
        create: {
          schoolId: paper.exam.schoolId,
          studentEnrollmentId: row.studentEnrollmentId,
          examPaperId: paper.id,
          examId: paper.examId,
          status: "GRADED",
        },
        update: { status: "GRADED" },
      });
      const percentage = paper.totalMarks ? (row.obtainedMarks / paper.totalMarks) * 100 : 0;
      const grade =
        percentage >= 90 ? "A1" : percentage >= 80 ? "A2" : percentage >= 70 ? "B1" : percentage >= 60 ? "B2" : percentage >= 50 ? "C1" : percentage >= 40 ? "C2" : percentage >= 33 ? "D" : "E";
      const result = await prisma.examResult.upsert({
        where: { submissionId: submission.id },
        create: {
          schoolId: paper.exam.schoolId,
          submissionId: submission.id,
          obtainedMarks: row.obtainedMarks,
          totalMarks: paper.totalMarks,
          percentage,
          grade,
          remarks: row.remarks,
          resultStatus: "GRADED",
        },
        update: {
          obtainedMarks: row.obtainedMarks,
          totalMarks: paper.totalMarks,
          percentage,
          grade,
          remarks: row.remarks,
          resultStatus: "GRADED",
        },
      });
      results.push(result);
    }
    return sendSuccess(res, results, "Marks saved");
  };

  publish = async (req: Request, res: Response) => {
    const body = z.object({ examId: z.number().int().positive() }).parse(req.body);
    const exam = await prisma.exam.findUnique({ where: { id: body.examId } });
    if (!exam) throw new AppError("Exam not found", 404);
    await assertSchoolAccess(req.user!, exam.schoolId);
    // Publishing releases results for every section of the class to families, so it
    // needs the school-wide code (coordinator / admin), not a section assignment.
    if (!hasWideAccess(req.user!, SCOPES.examsWrite)) {
      throw new AppError("Only an academic coordinator or admin can publish results", 403);
    }
    const fresh = await prisma.examResult.findMany({
      where: { submission: { examId: exam.id }, resultStatus: { not: "PUBLISHED" } },
      select: { submission: { select: { studentEnrollment: { select: { studentId: true } } } } },
    });
    await prisma.exam.update({ where: { id: exam.id }, data: { examStatus: "PUBLISHED" } });
    await prisma.examResult.updateMany({
      where: { submission: { examId: exam.id } },
      data: { resultStatus: "PUBLISHED" },
    });
    // Only children whose marks were not out yet, so publishing again stays quiet for the rest.
    const studentIds = [...new Set(fresh.map((r) => r.submission.studentEnrollment.studentId))];
    await notifyFamilies(studentIds, exam.schoolId, "RESULTS_PUBLISHED", (name) => ({
      title: `${name}'s results are out`,
      body: `Marks for ${exam.examName} can be seen now.`,
    }));
    await emitDomainEvent({
      eventType: "ResultsPublished",
      schoolId: exam.schoolId,
      academicYearId: exam.academicYearId,
      actorId: req.user!.id,
      entityType: "Exam",
      entityId: exam.id,
      metadata: { students: studentIds.length },
    });
    return sendSuccess(res, { ok: true }, "Results published");
  };

  reportCard = async (req: Request, res: Response) => {
    const enrollmentId = Number(req.query.enrollmentId);
    const academicYearId = Number(req.query.academicYearId);
    const enrollment = await prisma.studentEnrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        student: true,
        class: true,
        section: true,
        school: true,
        academicYear: true,
      },
    });
    if (!enrollment) throw new AppError("Enrollment not found", 404);
    await assertSchoolAccess(req.user!, enrollment.schoolId);
    // The enrollment id is caller-supplied, so school membership is not enough --
    // without this any classmate's marks would be readable by enumerating ids.
    if (!isPortalActor(req.user!) && !hasWideAccess(req.user!, SCOPES.examsRead)) {
      const scope = await resolveSectionScope(req.user!, enrollment.schoolId, SCOPES.examsRead);
      assertInScope(scope, enrollment.classId, enrollment.sectionId, enrollment.academicYearId);
    } else {
      await assertStudentReadable(req.user!, enrollment.schoolId, enrollment.studentId, [
        ...SCOPES.examsRead.wide,
      ]);
    }
    const results = await prisma.examResult.findMany({
      where: {
        resultStatus: "PUBLISHED",
        submission: {
          studentEnrollmentId: enrollmentId,
          exam: { academicYearId },
        },
      },
      include: {
        submission: { include: { exam: { include: { term: true } }, examPaper: true } },
      },
    });
    const [attendanceRows, boardResults] = await Promise.all([
      prisma.attendanceRow.findMany({ where: { studentEnrollmentId: enrollmentId } }),
      prisma.boardResult.findMany({
        where: { studentId: enrollment.studentId, publishedAt: { not: null } },
        orderBy: [{ examYear: "desc" }, { boardLevel: "desc" }],
      }),
    ]);
    const present = attendanceRows.filter((r) => r.status === "PRESENT").length;
    return sendSuccess(
      res,
      {
        enrollment,
        results,
        boardResults,
        attendancePct: attendanceRows.length ? Math.round((present / attendanceRows.length) * 100) : null,
      },
      "Report card",
    );
  };
}

const subjectSchema = z.object({
  subjectCode: z.string().min(1),
  subjectName: z.string().min(1),
  maxMarks: z.coerce.number().positive(),
  obtainedMarks: z.coerce.number().nonnegative(),
  grade: z.string().optional().nullable(),
});

function divisionFor(percentage: number, status: string): string | null {
  if (status !== "PASS") return null;
  if (percentage >= 60) return "FIRST";
  if (percentage >= 45) return "SECOND";
  if (percentage >= 33) return "THIRD";
  return null;
}

/**
 * Board results are external documents, not derived from the in-school exam engine.
 *
 * The school records the Class 10 / Class 12 marksheet after the board declares it, so
 * these endpoints are a straight register: staff write, families read their own.
 */
class BoardResultsController {
  list = async (req: Request, res: Response) => {
    const user = req.user!;
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(user, schoolId);

    const requestedStudentId = req.query.studentId ? Number(req.query.studentId) : undefined;
    const ownStudentIds = await resolveOwnStudentIds(user, schoolId);

    let studentFilter: { in: number[] } | number | undefined;
    if (ownStudentIds !== null) {
      // A student or parent account: never widen past their own linked students, even
      // when a tenant has also granted them the school-wide read code.
      const allowed = requestedStudentId
        ? ownStudentIds.filter((id) => id === requestedStudentId)
        : ownStudentIds;
      if (requestedStudentId && allowed.length === 0) throw new AppError("Access denied", 403);
      studentFilter = { in: allowed };
    } else {
      assertStaffActor(user);
      studentFilter = requestedStudentId;
      if (!hasWideAccess(user, SCOPES.examsRead)) {
        // Teacher: only students currently in one of their sections.
        const scope = await resolveSectionScope(user, schoolId, SCOPES.examsRead);
        const enrollments = scope.all
          ? []
          : await prisma.studentEnrollment.findMany({
              where: {
                schoolId,
                OR: scope.sections.length
                  ? scope.sections.map((s) => ({ classId: s.classId, sectionId: s.sectionId, academicYearId: s.academicYearId }))
                  : [{ id: -1 }],
              },
              select: { studentId: true },
            });
        const ids = Array.from(new Set(enrollments.map((e) => e.studentId)));
        if (requestedStudentId && !ids.includes(requestedStudentId)) throw new AppError("Access denied", 403);
        studentFilter = requestedStudentId ?? { in: ids };
      }
    }

    const boardLevel = req.query.boardLevel as "CLASS_10" | "CLASS_12" | undefined;
    const data = await prisma.boardResult.findMany({
      where: {
        schoolId,
        ...(studentFilter !== undefined ? { studentId: studentFilter } : {}),
        ...(boardLevel ? { boardLevel } : {}),
        // Families only ever see a declared marksheet; staff see drafts too.
        ...(ownStudentIds !== null ? { publishedAt: { not: null } } : {}),
      },
      include: {
        student: {
          select: { id: true, firstName: true, lastName: true, admissionNumber: true },
        },
      },
      orderBy: [{ examYear: "desc" }, { boardLevel: "desc" }],
    });
    return sendSuccess(res, data, "Board results");
  };

  upsert = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        studentId: z.number().int().positive(),
        boardName: z.string().min(1),
        boardLevel: z.enum(["CLASS_10", "CLASS_12"]),
        stream: z.string().optional().nullable(),
        examYear: z.number().int().min(1950).max(2200),
        rollNumber: z.string().min(1),
        registrationNumber: z.string().optional().nullable(),
        subjects: z.array(subjectSchema).min(1),
        cgpa: z.coerce.number().min(0).max(10).optional().nullable(),
        resultStatus: z.enum(["PASS", "FAIL", "COMPARTMENT", "AWAITED"]).default("AWAITED"),
        certificateUrl: z.string().url().optional().nullable(),
        remarks: z.string().optional().nullable(),
        declaredAt: z.coerce.date().optional().nullable(),
        publish: z.boolean().optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    assertStaffActor(req.user!);

    const student = await prisma.student.findFirst({
      where: { id: body.studentId, schoolId: body.schoolId },
      select: { id: true },
    });
    if (!student) throw new AppError("Student not found in this school", 404);

    for (const subject of body.subjects) {
      if (subject.obtainedMarks > subject.maxMarks) {
        throw new AppError(
          `${subject.subjectName}: obtained marks cannot exceed max marks`,
          400,
        );
      }
    }

    const totalMarks = body.subjects.reduce((sum, s) => sum + s.maxMarks, 0);
    const obtainedMarks = body.subjects.reduce((sum, s) => sum + s.obtainedMarks, 0);
    const percentage = totalMarks ? (obtainedMarks / totalMarks) * 100 : 0;
    const rounded = Math.round(percentage * 100) / 100;

    const payload = {
      schoolId: body.schoolId,
      studentId: body.studentId,
      boardName: body.boardName,
      boardLevel: body.boardLevel,
      stream: body.stream ?? null,
      examYear: body.examYear,
      rollNumber: body.rollNumber,
      registrationNumber: body.registrationNumber ?? null,
      subjects: body.subjects,
      totalMarks,
      obtainedMarks,
      percentage: rounded,
      cgpa: body.cgpa ?? null,
      division: divisionFor(rounded, body.resultStatus),
      resultStatus: body.resultStatus,
      certificateUrl: body.certificateUrl ?? null,
      remarks: body.remarks ?? null,
      declaredAt: body.declaredAt ?? null,
      publishedAt: body.publish ? new Date() : null,
    };

    const data = await prisma.boardResult.upsert({
      where: {
        studentId_boardLevel_examYear: {
          studentId: body.studentId,
          boardLevel: body.boardLevel,
          examYear: body.examYear,
        },
      },
      create: payload,
      update: payload,
    });
    return sendSuccess(res, data, "Board result saved", 201);
  };

  publish = async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const existing = await prisma.boardResult.findUnique({ where: { id } });
    if (!existing) throw new AppError("Board result not found", 404);
    await assertSchoolAccess(req.user!, existing.schoolId);
    assertStaffActor(req.user!);
    const publish = z.object({ publish: z.boolean().default(true) }).parse(req.body ?? {});
    const data = await prisma.boardResult.update({
      where: { id },
      data: { publishedAt: publish.publish ? new Date() : null },
    });
    if (publish.publish && !existing.publishedAt) {
      await notifyFamilies([existing.studentId], existing.schoolId, "RESULTS_PUBLISHED", (name) => ({
        title: `${name}'s board result is out`,
        body: `${existing.boardName} ${existing.examYear} result can be seen now.`,
      }));
      await emitDomainEvent({
        eventType: "BoardResultPublished",
        schoolId: existing.schoolId,
        actorId: req.user!.id,
        entityType: "BoardResult",
        entityId: id,
      });
    }
    return sendSuccess(res, data, publish.publish ? "Board result published" : "Board result unpublished");
  };

  remove = async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const existing = await prisma.boardResult.findUnique({ where: { id } });
    if (!existing) throw new AppError("Board result not found", 404);
    await assertSchoolAccess(req.user!, existing.schoolId);
    assertStaffActor(req.user!);
    await prisma.boardResult.delete({ where: { id } });
    return sendSuccess(res, { ok: true }, "Board result deleted");
  };
}

const controller = new ExamsController();
const router = Router();

router.get(
  "/",
  authenticate,
  requireAnyPermission("school.exams.read", "school.exams.read.assigned"),
  requireModule("EXAMS"),
  asyncHandler(controller.list),
);
router.post(
  "/",
  authenticate,
  requireAnyPermission("school.exams.manage", "school.exams.manage.assigned"),
  requireModule("EXAMS"),
  asyncHandler(controller.create),
);
router.post(
  "/papers",
  authenticate,
  requireAnyPermission("school.exams.manage", "school.exams.manage.assigned"),
  requireModule("EXAMS"),
  asyncHandler(controller.createPaper),
);
router.get(
  "/papers/:paperId",
  authenticate,
  requireAnyPermission("school.exams.read", "school.exams.read.assigned"),
  requireModule("EXAMS"),
  asyncHandler(controller.getPaper),
);
router.post(
  "/marks",
  authenticate,
  requireAnyPermission("school.exams.manage", "school.exams.manage.assigned"),
  requireModule("EXAMS"),
  asyncHandler(controller.bulkMarks),
);
router.post(
  "/publish",
  authenticate,
  requirePermission("school.exams.manage"),
  requireModule("EXAMS"),
  asyncHandler(controller.publish),
);
router.get(
  "/report-card",
  authenticate,
  requireAnyPermission("school.exams.read", "school.exams.read.assigned", "school.exams.read.own"),
  requireModule("EXAMS"),
  asyncHandler(controller.reportCard),
);


const boardResults = new BoardResultsController();

router.get(
  "/board-results",
  authenticate,
  requireAnyPermission("school.exams.read", "school.exams.read.assigned", "school.exams.read.own"),
  requireModule("EXAMS"),
  asyncHandler(boardResults.list),
);
router.post(
  "/board-results",
  authenticate,
  requirePermission("school.exams.manage"),
  requireModule("EXAMS"),
  asyncHandler(boardResults.upsert),
);
router.patch(
  "/board-results/:id/publish",
  authenticate,
  requirePermission("school.exams.manage"),
  requireModule("EXAMS"),
  asyncHandler(boardResults.publish),
);
router.delete(
  "/board-results/:id",
  authenticate,
  requirePermission("school.exams.manage"),
  requireModule("EXAMS"),
  asyncHandler(boardResults.remove),
);

export const examsRoutes = router;
