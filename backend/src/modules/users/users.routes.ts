import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requireSuperAdmin,
  sendSuccess,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";

class UsersController {
  list = async (_req: Request, res: Response) => {
    const data = await prisma.user.findMany({
      select: {
        id: true,
        emailId: true,
        isActive: true,
        isVerified: true,
        organizationId: true,
        schoolId: true,
        createdAt: true,
        roles: { include: { role: true } },
        schoolCreatorProfile: true,
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return sendSuccess(res, data, "Users");
  };
}

const controller = new UsersController();
const router = Router();

router.get(
  "/",
  authenticate,
  requireSuperAdmin,
  asyncHandler(controller.list),
);
router.get(
  "/audit",
  authenticate,
  requireSuperAdmin,
  asyncHandler(async (_req, res) => {
    const data = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { user: { select: { emailId: true } } },
    });
    return sendSuccess(res, data, "Audit log");
  }),
);

export const usersRoutes = router;
