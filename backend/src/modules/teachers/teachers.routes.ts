import { z } from "zod";
import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  sendSuccess,
  AppError,
  hashPassword,
  requireModule,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { schoolScopeKey } from "../../common/rbac";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheInvalidate,
  cacheKeys,
} from "../../infrastructure/cache";

const teacherSchema = z.object({
  schoolId: z.number().int().positive(),
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phoneNumber: z.string().min(1),
  designation: z.string().default("Teacher"),
  address: z.string().default(""),
  city: z.string().default(""),
  state: z.string().default(""),
  zipCode: z.string().default(""),
  country: z.string().default(""),
});

const assignSchema = z.object({
  schoolId: z.number().int().positive(),
  teacherId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  subjectId: z.number().int().positive().optional(),
  asClassTeacher: z.boolean().optional(),
});

class TeachersController {
  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await cacheGetOrSet(cacheKeys.teachers(schoolId), CACHE_TTL.lookup, () =>
      prisma.teacher.findMany({
        where: { schoolId },
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, emailId: true, isActive: true } },
          teacherClassAssignments: true,
          classTeacherAssignments: true,
        },
      }),
    );
    return sendSuccess(res, data, "Teachers");
  };

  create = async (req: Request, res: Response) => {
    const body = teacherSchema.parse(req.body);
    const school = await assertSchoolAccess(req.user!, body.schoolId);
    const email = body.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { emailId: email } });
    if (existing) throw new AppError("Email already registered", 409);

    const teacherRole = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(body.schoolId, "TEACHER") },
    });
    if (!teacherRole) throw new AppError("TEACHER school role missing (recreate school?)", 500);

    const passwordHash = await hashPassword(body.password);

    const data = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          emailId: email,
          password: passwordHash,
          isVerified: true,
          isActive: true,
          organizationId: school.organizationId,
          schoolId: body.schoolId,
        },
      });
      await tx.userRole.create({ data: { userId: user.id, roleId: teacherRole.id } });
      await tx.organizationMember.create({
        data: {
          organizationId: school.organizationId,
          userId: user.id,
          membershipType: "STAFF",
          schoolId: body.schoolId,
        },
      });
      return tx.teacher.create({
        data: {
          userId: user.id,
          schoolId: body.schoolId,
          firstName: body.firstName,
          lastName: body.lastName,
          email,
          phoneNumber: body.phoneNumber,
          designation: body.designation,
          address: body.address,
          city: body.city,
          state: body.state,
          zipCode: body.zipCode,
          country: body.country,
        },
      });
    });

    await cacheInvalidate(cacheKeys.teachers(body.schoolId));
    return sendSuccess(res, data, "Teacher created", 201);
  };

  assign = async (req: Request, res: Response) => {
    const body = assignSchema.parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);

    const section = { classId: body.classId, sectionId: body.sectionId, academicYearId: body.academicYearId };

    // One request can make someone class teacher *and* give them a subject; do both.
    if (body.asClassTeacher || body.subjectId) {
      let classTeacher = null;
      let subject = null;
      let created = false;

      if (body.asClassTeacher) {
        const current = await prisma.classTeacherAssignment.findUnique({
          where: { classId_sectionId_academicYearId: section },
          include: { teacher: { select: { firstName: true, lastName: true } } },
        });
        if (current && current.teacherId !== body.teacherId) {
          throw new AppError(
            `This section already has a class teacher: ${current.teacher.firstName} ${current.teacher.lastName}. Remove that assignment first.`,
            409,
          );
        }
        if (current) classTeacher = current;
        else {
          classTeacher = await prisma.classTeacherAssignment.create({
            data: { schoolId: body.schoolId, teacherId: body.teacherId, ...section },
          });
          created = true;
        }
      }

      if (body.subjectId) {
        const existing = await prisma.teacherSubjectAssignment.findFirst({
          where: { teacherId: body.teacherId, subjectId: body.subjectId, ...section },
        });
        if (existing && !body.asClassTeacher) {
          throw new AppError("This teacher already teaches this subject in this section", 409);
        }
        if (existing) subject = existing;
        else {
          subject = await prisma.teacherSubjectAssignment.create({
            data: { schoolId: body.schoolId, teacherId: body.teacherId, subjectId: body.subjectId, ...section },
          });
          created = true;
        }
      }

      if (!created) throw new AppError("This assignment already exists", 409);
      await cacheInvalidate(cacheKeys.teachers(body.schoolId));
      const message =
        classTeacher && subject ? "Class teacher and subject assigned" : classTeacher ? "Class teacher assigned" : "Teacher subject assigned";
      return sendSuccess(res, subject ?? classTeacher, message, 201);
    }

    const already = await prisma.teacherClassAssignment.findFirst({ where: { teacherId: body.teacherId, ...section } });
    if (already) throw new AppError("This teacher is already assigned to this section", 409);
    const data = await prisma.teacherClassAssignment.create({
      data: {
        schoolId: body.schoolId,
        teacherId: body.teacherId,
        classId: body.classId,
        sectionId: body.sectionId,
        academicYearId: body.academicYearId,
      },
    });
    await cacheInvalidate(cacheKeys.teachers(body.schoolId));
    return sendSuccess(res, data, "Teacher class assigned", 201);
  };
}

const controller = new TeachersController();
const router = Router();

router.get(
  "/",
  authenticate,
  requirePermission("school.teachers.read"),
  requireModule("TEACHERS"),
  asyncHandler(controller.list),
);
router.post(
  "/",
  authenticate,
  requirePermission("school.teachers.manage"),
  requireModule("TEACHERS"),
  asyncHandler(controller.create),
);
router.post(
  "/assignments",
  authenticate,
  requirePermission("school.teachers.manage"),
  requireModule("TEACHERS"),
  asyncHandler(controller.assign),
);

export const teachersRoutes = router;
