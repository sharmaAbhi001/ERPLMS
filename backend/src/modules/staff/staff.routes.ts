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
import { canAssignSchoolAdmin, schoolScopeKey } from "../../common/rbac";

const staffSchema = z.object({
  schoolId: z.number().int().positive(),
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phoneNumber: z.string().min(1),
  designation: z.string().min(1),
  roleCode: z
    .enum(["STAFF", "ACCOUNTANT", "HR_MANAGER", "RECEPTIONIST", "LIBRARIAN", "ACADEMIC_COORDINATOR", "SCHOOL_ADMIN"])
    .default("STAFF"),
  address: z.string().default(""),
  city: z.string().default(""),
  state: z.string().default(""),
  zipCode: z.string().default(""),
  country: z.string().default(""),
});

class StaffController {
  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.staff.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { id: true, emailId: true, isActive: true, roles: { include: { role: true } } } } },
    });
    return sendSuccess(res, data, "Staff");
  };

  create = async (req: Request, res: Response) => {
    const body = staffSchema.parse(req.body);
    const school = await assertSchoolAccess(req.user!, body.schoolId);
    if (body.roleCode === "SCHOOL_ADMIN" && !canAssignSchoolAdmin(req.user!)) {
      throw new AppError("Only org owners or school admins can create SCHOOL_ADMIN", 403);
    }
    const email = body.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { emailId: email } })) {
      throw new AppError("Email already registered", 409);
    }
    const role = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(body.schoolId, body.roleCode) },
    });
    if (!role) {
      throw new AppError("This school does not have that role yet. Ask your administrator to add it.", 409);
    }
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
      await tx.organizationMember.create({
        data: {
          organizationId: school.organizationId,
          userId: user.id,
          membershipType: "STAFF",
          schoolId: body.schoolId,
        },
      });
      return tx.staff.create({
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

    return sendSuccess(res, data, "Staff created", 201);
  };
}

const controller = new StaffController();
const router = Router();

router.get(
  "/",
  authenticate,
  requirePermission("school.staff.read"),
  requireModule("STAFF"),
  asyncHandler(controller.list),
);
router.post(
  "/",
  authenticate,
  requirePermission("school.staff.manage"),
  requireModule("STAFF"),
  asyncHandler(controller.create),
);

export const staffRoutes = router;
