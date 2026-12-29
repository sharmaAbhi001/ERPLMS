import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import { asyncHandler, authenticate, requirePermission, sendSuccess } from "../../common";
import { activityQuerySchema, listActivity } from "../../common/activity";
import { getUserOrgId } from "../../common/tenant";
import { orgReportsService } from "./org-reports.service";

const querySchema = z.object({
  schoolId: z.coerce.number().int().positive().optional(),
  year: z.string().trim().min(1).max(64).optional(),
  organizationId: z.coerce.number().int().positive().optional(),
});

const router = Router();
router.use(authenticate, requirePermission("org.schools.read"));

router.get(
  "/options",
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await orgReportsService.options(req.user!, querySchema.parse(req.query)), "Report options"),
  ),
);
router.get(
  "/overview",
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await orgReportsService.overview(req.user!, querySchema.parse(req.query)), "Organization overview"),
  ),
);
for (const report of ["fees", "attendance", "exams", "staff", "plan"] as const) {
  router.get(
    `/${report}`,
    asyncHandler(async (req: Request, res: Response) =>
      sendSuccess(res, await orgReportsService[report](req.user!, querySchema.parse(req.query)), `Organization ${report}`),
    ),
  );
}

router.get(
  "/activity",
  requirePermission("org.staff.read"),
  asyncHandler(async (req: Request, res: Response) => {
    // Throws when there is no organization, so nobody but the Super Admin reads every record.
    const organizationId = getUserOrgId(req.user!);
    return sendSuccess(res, await listActivity(activityQuerySchema.parse(req.query), organizationId), "Organization activity");
  }),
);

router.get(
  "/schools/:schoolId",
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = z.coerce.number().int().positive().parse(req.params.schoolId);
    return sendSuccess(res, await orgReportsService.school(req.user!, schoolId, querySchema.parse(req.query).year), "School details");
  }),
);

export const orgReportsRoutes = router;
