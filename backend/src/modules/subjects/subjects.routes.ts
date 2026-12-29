import { z } from "zod";
import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  sendSuccess,
  requireModule,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheInvalidate,
  cacheKeys,
} from "../../infrastructure/cache";

const subjectSchema = z.object({
  schoolId: z.number().int().positive(),
  subjectName: z.string().min(1),
  subjectCode: z.string().min(1),
  subjectDescription: z.string().optional(),
});

class SubjectsController {
  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await cacheGetOrSet(cacheKeys.subjects(schoolId), CACHE_TTL.lookup, () =>
      prisma.subject.findMany({
        where: { schoolId },
        orderBy: { subjectName: "asc" },
      }),
    );
    return sendSuccess(res, data, "Subjects");
  };

  create = async (req: Request, res: Response) => {
    const body = subjectSchema.parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const data = await prisma.subject.create({
      data: {
        schoolId: body.schoolId,
        subjectName: body.subjectName,
        subjectCode: body.subjectCode.toUpperCase(),
        subjectDescription: body.subjectDescription,
      },
    });
    await cacheInvalidate(cacheKeys.subjects(body.schoolId));
    return sendSuccess(res, data, "Subject created", 201);
  };
}

const controller = new SubjectsController();
const router = Router();

router.get(
  "/",
  authenticate,
  requirePermission("school.subjects.read"),
  requireModule("ACADEMICS"),
  asyncHandler(controller.list),
);
router.post(
  "/",
  authenticate,
  requirePermission("school.subjects.manage"),
  requireModule("ACADEMICS"),
  asyncHandler(controller.create),
);

export const subjectsRoutes = router;
