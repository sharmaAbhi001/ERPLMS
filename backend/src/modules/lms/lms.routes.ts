import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireModule,
  sendSuccess,
  AppError,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertEnrollmentActor, assertSchoolAccess, isPortalActor } from "../../common/schoolAccess";
import type { AuthUser } from "../../types/express";

const courseSchema = z.object({
  schoolId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive().optional().nullable(),
  title: z.string().min(1),
  code: z.string().min(1),
  description: z.string().optional(),
});

/** Schoolwork is done by the student (or entered by a teacher), and only in a course they are in. */
async function assertDoesWork(user: AuthUser, enrollmentId: number, course: { id: number; schoolId: number }) {
  await assertSchoolAccess(user, course.schoolId);
  const enrollment = await assertEnrollmentActor(user, enrollmentId, course.schoolId, "school.lms.manage");
  if (isPortalActor(user) && enrollment.student.userId !== user.id) throw new AppError("Only the student can do this", 403);
  const inCourse = await prisma.lmsEnrollment.findUnique({ where: { courseId_studentEnrollmentId: { courseId: course.id, studentEnrollmentId: enrollmentId } } });
  if (!inCourse) throw new AppError("Not enrolled in this course", 400);
  return inCourse;
}

class LmsController {
  listCourses = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.lmsCourse.findMany({
      where: {
        schoolId,
        ...(req.query.academicYearId ? { academicYearId: Number(req.query.academicYearId) } : {}),
        // A student or parent sees only the courses their family is in.
        ...(isPortalActor(req.user!)
          ? { enrollments: { some: { studentEnrollment: { student: { OR: [{ userId: req.user!.id }, { parentStudents: { some: { parent: { userId: req.user!.id } } } }] } } } } }
          : {}),
      },
      include: { modules: { include: { lessons: true } }, _count: { select: { enrollments: true } } },
      orderBy: { createdAt: "desc" },
    });
    return sendSuccess(res, data, "Courses");
  };

  createCourse = async (req: Request, res: Response) => {
    const body = courseSchema.parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const data = await prisma.lmsCourse.create({
      data: {
        ...body,
        classId: body.classId ?? null,
        teacherUserId: req.user!.id,
        code: body.code.toUpperCase(),
        status: "PUBLISHED",
      },
    });
    return sendSuccess(res, data, "Course created", 201);
  };

  addModule = async (req: Request, res: Response) => {
    const body = z
      .object({ courseId: z.number().int().positive(), title: z.string().min(1), sortOrder: z.number().optional() })
      .parse(req.body);
    const course = await prisma.lmsCourse.findUnique({ where: { id: body.courseId } });
    if (!course) throw new AppError("Course not found", 404);
    await assertSchoolAccess(req.user!, course.schoolId);
    const data = await prisma.lmsModule.create({ data: body });
    return sendSuccess(res, data, "Module created", 201);
  };

  addLesson = async (req: Request, res: Response) => {
    const body = z
      .object({
        moduleId: z.number().int().positive(),
        title: z.string().min(1),
        lessonType: z.string().default("ARTICLE"),
        content: z.string().optional(),
        resourceUrl: z.string().optional(),
        sortOrder: z.number().optional(),
      })
      .parse(req.body);
    const mod = await prisma.lmsModule.findUnique({ where: { id: body.moduleId }, include: { course: true } });
    if (!mod) throw new AppError("Module not found", 404);
    await assertSchoolAccess(req.user!, mod.course.schoolId);
    const data = await prisma.lmsLesson.create({ data: body });
    return sendSuccess(res, data, "Lesson created", 201);
  };

  enrollClass = async (req: Request, res: Response) => {
    const body = z
      .object({
        courseId: z.number().int().positive(),
        classId: z.number().int().positive(),
        academicYearId: z.number().int().positive(),
      })
      .parse(req.body);
    const course = await prisma.lmsCourse.findUnique({ where: { id: body.courseId } });
    if (!course) throw new AppError("Course not found", 404);
    await assertSchoolAccess(req.user!, course.schoolId);
    const enrollments = await prisma.studentEnrollment.findMany({
      where: {
        classId: body.classId,
        academicYearId: body.academicYearId,
        schoolId: course.schoolId,
        status: "ACTIVE",
      },
    });
    let created = 0;
    for (const e of enrollments) {
      await prisma.lmsEnrollment.upsert({
        where: { courseId_studentEnrollmentId: { courseId: course.id, studentEnrollmentId: e.id } },
        create: { courseId: course.id, studentEnrollmentId: e.id },
        update: {},
      });
      created += 1;
    }
    return sendSuccess(res, { enrolled: created }, "Class enrolled");
  };

  completeLesson = async (req: Request, res: Response) => {
    const body = z
      .object({
        lessonId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
        timeSpentSec: z.number().int().optional(),
      })
      .parse(req.body);
    const lesson = await prisma.lmsLesson.findUnique({
      where: { id: body.lessonId },
      include: { module: { include: { course: true } } },
    });
    if (!lesson) throw new AppError("Lesson not found", 404);
    const enrollment = await assertDoesWork(req.user!, body.studentEnrollmentId, lesson.module.course);
    const data = await prisma.lmsLessonProgress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId: lesson.id } },
      create: {
        enrollmentId: enrollment.id,
        lessonId: lesson.id,
        completedAt: new Date(),
        timeSpentSec: body.timeSpentSec ?? 0,
      },
      update: { completedAt: new Date(), timeSpentSec: body.timeSpentSec ?? 0 },
    });
    return sendSuccess(res, data, "Progress saved");
  };

  createAssignment = async (req: Request, res: Response) => {
    const body = z
      .object({
        courseId: z.number().int().positive(),
        title: z.string().min(1),
        instructions: z.string().optional(),
        dueAt: z.coerce.date().optional(),
        maxMarks: z.number().int().positive().optional(),
      })
      .parse(req.body);
    const course = await prisma.lmsCourse.findUnique({ where: { id: body.courseId } });
    if (!course) throw new AppError("Course not found", 404);
    await assertSchoolAccess(req.user!, course.schoolId);
    const data = await prisma.lmsAssignment.create({ data: body });
    return sendSuccess(res, data, "Assignment created", 201);
  };

  submitAssignment = async (req: Request, res: Response) => {
    const body = z
      .object({
        assignmentId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
        content: z.string().trim().min(1, "Write your answer first").max(20_000),
      })
      .parse(req.body);
    const assignment = await prisma.lmsAssignment.findUnique({
      where: { id: body.assignmentId },
      include: { course: true },
    });
    if (!assignment) throw new AppError("Assignment not found", 404);
    await assertDoesWork(req.user!, body.studentEnrollmentId, assignment.course);
    const before = await prisma.lmsAssignmentSubmission.findUnique({
      where: { assignmentId_studentEnrollmentId: { assignmentId: body.assignmentId, studentEnrollmentId: body.studentEnrollmentId } },
    });
    if (before?.status === "GRADED") throw new AppError("This is already marked, so it cannot be changed", 409);
    const data = await prisma.lmsAssignmentSubmission.upsert({
      where: {
        assignmentId_studentEnrollmentId: {
          assignmentId: body.assignmentId,
          studentEnrollmentId: body.studentEnrollmentId,
        },
      },
      create: { ...body, status: "SUBMITTED" },
      update: { content: body.content, status: "SUBMITTED" },
    });
    return sendSuccess(res, data, "Submitted");
  };

  gradeAssignment = async (req: Request, res: Response) => {
    const body = z
      .object({ submissionId: z.number().int().positive(), marks: z.coerce.number().nonnegative() })
      .parse(req.body);
    const sub = await prisma.lmsAssignmentSubmission.findUnique({
      where: { id: body.submissionId },
      include: { assignment: { include: { course: true } } },
    });
    if (!sub) throw new AppError("Submission not found", 404);
    await assertSchoolAccess(req.user!, sub.assignment.course.schoolId);
    const data = await prisma.lmsAssignmentSubmission.update({
      where: { id: body.submissionId },
      data: { marks: body.marks, status: "GRADED" },
    });
    return sendSuccess(res, data, "Graded");
  };

  createQuiz = async (req: Request, res: Response) => {
    const body = z
      .object({
        courseId: z.number().int().positive(),
        title: z.string().min(1),
        questions: z.array(
          z.object({
            prompt: z.string(),
            options: z.array(z.string()),
            correctIndex: z.number().int().nonnegative(),
          }),
        ),
      })
      .parse(req.body);
    const course = await prisma.lmsCourse.findUnique({ where: { id: body.courseId } });
    if (!course) throw new AppError("Course not found", 404);
    await assertSchoolAccess(req.user!, course.schoolId);
    const data = await prisma.lmsQuiz.create({
      data: { courseId: body.courseId, title: body.title, questions: body.questions },
    });
    return sendSuccess(res, data, "Quiz created", 201);
  };

  attemptQuiz = async (req: Request, res: Response) => {
    const body = z
      .object({
        quizId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
        answers: z.array(z.number().int()),
      })
      .parse(req.body);
    const quiz = await prisma.lmsQuiz.findUnique({ where: { id: body.quizId }, include: { course: true } });
    if (!quiz) throw new AppError("Quiz not found", 404);
    await assertDoesWork(req.user!, body.studentEnrollmentId, quiz.course);
    const questions = quiz.questions as Array<{ correctIndex: number }>;
    const right = questions.map((q, i) => body.answers[i] === q.correctIndex);
    const score = right.filter(Boolean).length;
    const data = await prisma.lmsQuizAttempt.create({
      data: {
        quizId: quiz.id,
        studentEnrollmentId: body.studentEnrollmentId,
        answers: body.answers,
        score,
        maxScore: questions.length,
      },
    });
    return sendSuccess(res, { ...data, right }, "Attempt recorded", 201);
  };

  myCourses = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    await assertSchoolAccess(req.user!, schoolId);
    const enrollment = await prisma.studentEnrollment.findFirst({
      where: {
        schoolId,
        academicYearId,
        status: "ACTIVE",
        OR: [{ student: { userId: req.user!.id } }, { student: { parentStudents: { some: { parent: { userId: req.user!.id } } } } }],
      },
    });
    if (!enrollment) return sendSuccess(res, [], "Courses");
    const data = await prisma.lmsEnrollment.findMany({
      where: { studentEnrollmentId: enrollment.id },
      include: {
        course: { include: { modules: { include: { lessons: true } } } },
        progress: true,
      },
    });
    return sendSuccess(res, data, "My courses");
  };
}

const c = new LmsController();
const g = [authenticate, requireModule("LMS")] as const;
const router = Router();
router.get("/courses", ...g, requirePermission("school.lms.read"), asyncHandler(c.listCourses));
router.post("/courses", ...g, requirePermission("school.lms.manage"), asyncHandler(c.createCourse));
router.post("/modules", ...g, requirePermission("school.lms.manage"), asyncHandler(c.addModule));
router.post("/lessons", ...g, requirePermission("school.lms.manage"), asyncHandler(c.addLesson));
router.post("/enroll-class", ...g, requirePermission("school.lms.manage"), asyncHandler(c.enrollClass));
router.post("/progress", ...g, requirePermission("school.lms.read"), asyncHandler(c.completeLesson));
router.post("/assignments", ...g, requirePermission("school.lms.manage"), asyncHandler(c.createAssignment));
router.post("/assignments/submit", ...g, requirePermission("school.lms.read"), asyncHandler(c.submitAssignment));
router.post("/assignments/grade", ...g, requirePermission("school.lms.manage"), asyncHandler(c.gradeAssignment));
router.post("/quizzes", ...g, requirePermission("school.lms.manage"), asyncHandler(c.createQuiz));
router.post("/quizzes/attempt", ...g, requirePermission("school.lms.read"), asyncHandler(c.attemptQuiz));
router.get("/me", ...g, requirePermission("school.lms.read"), asyncHandler(c.myCourses));

export const lmsRoutes = router;
