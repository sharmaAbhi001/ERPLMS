import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requireSuperAdmin,
  sendSuccess,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { z } from "zod";

class PlansController {
  list = async (req: Request, res: Response) => {
    const isSuper = req.user?.isSuperAdmin;
    const data = await prisma.plan.findMany({
      where: isSuper
        ? undefined
        : { isActive: true, isDeleted: false },
      include: {
        features: { include: { feature: true } },
        planModules: { include: { module: true } },
      },
      orderBy: [{ planPrice: "asc" }, { planName: "asc" }],
    });
    return sendSuccess(res, data, "Plans");
  };

  create = async (req: Request, res: Response) => {
    const body = z
      .object({
        planName: z.string().min(1),
        planCode: z.string().min(1),
        planDescription: z.string().optional(),
        planPrice: z.coerce.number().nonnegative(),
        durationInDays: z.number().int().positive(),
      })
      .parse(req.body);
    const data = await prisma.plan.create({
      data: {
        planName: body.planName,
        planCode: body.planCode.toUpperCase(),
        planDescription: body.planDescription,
        planPrice: body.planPrice,
        durationInDays: body.durationInDays,
      },
    });
    return sendSuccess(res, data, "Plan created", 201);
  };
}

const controller = new PlansController();
const router = Router();

router.get("/", authenticate, asyncHandler(controller.list));
router.post(
  "/",
  authenticate,
  requireSuperAdmin,
  asyncHandler(controller.create),
);

export const plansRoutes = router;
