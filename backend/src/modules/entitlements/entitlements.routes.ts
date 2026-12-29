import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import {
  asyncHandler,
  authenticate,
  requireSuperAdmin,
  sendSuccess,
  AppError,
  assertOrgAccess,
} from "../../common";
import {
  MODULE_CATALOG,
  resolveEnabledModules,
  ensureOrgEnterpriseSubscription,
  ensureSchoolSubscription,
} from "../../common/entitlements";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheInvalidate,
  cacheKeys,
} from "../../infrastructure/cache";

class EntitlementsController {
  catalog = async (_req: Request, res: Response) => {
    const modules = await prisma.platformModule.findMany({ orderBy: { sortOrder: "asc" } });
    return sendSuccess(res, modules.length ? modules : MODULE_CATALOG, "Module catalog");
  };

  mine = async (req: Request, res: Response) => {
    const schoolId = req.query.schoolId ? Number(req.query.schoolId) : req.user!.schoolId;
    if (schoolId) await assertSchoolAccess(req.user!, schoolId);
    const load = () =>
      resolveEnabledModules({
        organizationId: req.user!.organizationId,
        schoolId,
      });
    const modules = schoolId
      ? await cacheGetOrSet(cacheKeys.entitlements(schoolId), CACHE_TTL.lookup, load)
      : await load();
    return sendSuccess(res, { modules }, "Entitlements");
  };

  orgSubscription = async (req: Request, res: Response) => {
    const requested = req.query.organizationId ? Number(req.query.organizationId) : null;
    const organizationId = req.user!.isSuperAdmin
      ? (requested || req.user!.organizationId)
      : req.user!.organizationId;
    if (!organizationId) throw new AppError("organizationId required", 400);
    if (!req.user!.isSuperAdmin) assertOrgAccess(req.user!, organizationId);
    const data = await prisma.organizationSubscription.findMany({
      where: { organizationId },
      include: { plan: { include: { planModules: { include: { module: true } } } } },
      orderBy: { createdAt: "desc" },
    });
    return sendSuccess(res, data, "Organization subscriptions");
  };

  assignOrgPlan = async (req: Request, res: Response) => {
    const body = z
      .object({
        organizationId: z.number().int().positive(),
        planCode: z.string().min(1),
        expiresAt: z.coerce.date().optional(),
      })
      .parse(req.body);
    const plan = await prisma.plan.findUnique({ where: { planCode: body.planCode.toUpperCase() } });
    if (!plan) throw new AppError("Plan not found", 404);
    await prisma.organizationSubscription.updateMany({
      where: { organizationId: body.organizationId, status: "ACTIVE" },
      data: { status: "CANCELLED" },
    });
    const expiresAt = body.expiresAt ?? new Date(Date.now() + plan.durationInDays * 86400000);
    const sub = await prisma.organizationSubscription.create({
      data: {
        organizationId: body.organizationId,
        planId: plan.id,
        status: "ACTIVE",
        expiresAt,
      },
    });
    const schools = await prisma.school.findMany({ where: { organizationId: body.organizationId } });
    for (const s of schools) {
      await prisma.schoolSubscription.updateMany({
        where: { schoolId: s.id, status: "ACTIVE" },
        data: { status: "CANCELLED" },
      });
      await prisma.schoolSubscription.create({
        data: {
          schoolId: s.id,
          planId: plan.id,
          status: "ACTIVE",
          startsAt: new Date(),
          expiresAt,
        },
      });
    }
    await cacheInvalidate(...schools.map((s) => cacheKeys.entitlements(s.id)));
    return sendSuccess(res, sub, "Subscription assigned", 201);
  };

  schoolOverrides = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.schoolModuleOverride.findMany({
      where: { schoolId },
      include: { module: true },
    });
    return sendSuccess(res, data, "School module overrides");
  };

  setOverride = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        moduleCode: z.string().min(1),
        enabled: z.boolean(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const mod = await prisma.platformModule.findUnique({ where: { moduleCode: body.moduleCode } });
    if (!mod) throw new AppError("Module not found", 404);
    const row = await prisma.schoolModuleOverride.upsert({
      where: { schoolId_moduleId: { schoolId: body.schoolId, moduleId: mod.id } },
      create: { schoolId: body.schoolId, moduleId: mod.id, enabled: body.enabled },
      update: { enabled: body.enabled },
    });
    await cacheInvalidate(cacheKeys.entitlements(body.schoolId));
    return sendSuccess(res, row, "Override saved");
  };

  bootstrap = async (req: Request, res: Response) => {
    const orgId = Number(req.body.organizationId);
    const schoolId = req.body.schoolId ? Number(req.body.schoolId) : null;
    await ensureOrgEnterpriseSubscription(orgId);
    if (schoolId) {
      await ensureSchoolSubscription(schoolId, orgId);
      await cacheInvalidate(cacheKeys.entitlements(schoolId));
    }
    return sendSuccess(res, { ok: true }, "Entitlements bootstrapped");
  };
}

const c = new EntitlementsController();
const router = Router();

router.get("/catalog", authenticate, asyncHandler(c.catalog));
router.get("/me", authenticate, asyncHandler(c.mine));
router.get("/org", authenticate, asyncHandler(c.orgSubscription));
router.post("/org", authenticate, requireSuperAdmin, asyncHandler(c.assignOrgPlan));
router.get("/overrides", authenticate, asyncHandler(c.schoolOverrides));
router.put("/overrides", authenticate, requireSuperAdmin, asyncHandler(c.setOverride));
router.post("/bootstrap", authenticate, requireSuperAdmin, asyncHandler(c.bootstrap));

export const entitlementsRoutes = router;
export { EntitlementsController };
