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

const parentSchema = z.object({
  schoolId: z.number().int().positive(),
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phoneNumber: z.string().min(1),
  address: z.string().default(""),
  city: z.string().default(""),
  state: z.string().default(""),
  zipCode: z.string().default(""),
  country: z.string().default(""),
  studentId: z.number().int().positive().optional(),
  relationship: z.enum(["FATHER", "MOTHER", "GUARDIAN", "OTHER"]).optional(),
});

class ParentsController {
  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.parent.findMany({
      where: { schoolId },
      include: {
        parentStudents: { include: { student: true } },
        user: { select: { id: true, emailId: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return sendSuccess(res, data, "Parents");
  };

  create = async (req: Request, res: Response) => {
    const body = parentSchema.parse(req.body);
    const school = await assertSchoolAccess(req.user!, body.schoolId);
    const email = body.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { emailId: email } })) {
      throw new AppError("Email already registered", 409);
    }
    const role = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(body.schoolId, "PARENT") },
    });
    if (!role) throw new AppError("PARENT school role missing", 500);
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
      await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
      const parent = await tx.parent.create({
        data: {
          userId: user.id,
          schoolId: body.schoolId,
          firstName: body.firstName,
          lastName: body.lastName,
          email,
          phoneNumber: body.phoneNumber,
          address: body.address,
          city: body.city,
          state: body.state,
          zipCode: body.zipCode,
          country: body.country,
        },
      });
      if (body.studentId) {
        const student = await tx.student.findFirst({
          where: { id: body.studentId, schoolId: body.schoolId },
        });
        if (!student) throw new AppError("Student not found", 404);
        await tx.parentStudent.create({
          data: {
            parentId: parent.id,
            studentId: body.studentId,
            relationship: body.relationship ?? "GUARDIAN",
            isPrimary: true,
          },
        });
      }
      return parent;
    });

    return sendSuccess(res, data, "Parent created", 201);
  };
}

const controller = new ParentsController();
const router = Router();

router.get(
  "/",
  authenticate,
  requirePermission("school.parents.read"),
  requireModule("PARENTS"),
  asyncHandler(controller.list),
);
router.post(
  "/",
  authenticate,
  requirePermission("school.parents.manage"),
  requireModule("PARENTS"),
  asyncHandler(controller.create),
);

export const parentsRoutes = router;
