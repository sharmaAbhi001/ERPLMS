import type { NextFunction, Request, Response } from "express";
import { prisma } from "../infrastructure/prisma/prisma.client";
import { AppError } from "./AppError";
import { config } from "../config";

export const MODULE_CATALOG: Array<{
  code: string;
  name: string;
  description: string;
  sortOrder: number;
}> = [
  { code: "STUDENTS", name: "Students", description: "Student information system", sortOrder: 10 },
  { code: "PARENTS", name: "Parents", description: "Guardian records and accounts", sortOrder: 20 },
  { code: "TEACHERS", name: "Teachers", description: "Teacher directory and assignments", sortOrder: 30 },
  { code: "STAFF", name: "Staff", description: "Non-teaching staff", sortOrder: 40 },
  { code: "ACADEMICS", name: "Academics", description: "Years, terms, classes, subjects", sortOrder: 50 },
  { code: "ATTENDANCE", name: "Attendance", description: "Daily attendance", sortOrder: 60 },
  { code: "FEES", name: "Fees", description: "Fee plans, dues, receipts", sortOrder: 70 },
  { code: "TIMETABLE", name: "Timetable", description: "Periods and weekly schedules", sortOrder: 80 },
  { code: "EXAMS", name: "Exams", description: "Exams, marks, report cards", sortOrder: 90 },
  { code: "IMPORT", name: "Import & migration", description: "CSV, Excel, PDF register import", sortOrder: 100 },
  { code: "COMMUNICATION", name: "Communication", description: "Notices and in-app inbox", sortOrder: 110 },
  { code: "PARENT_PORTAL", name: "Parent portal", description: "Parent web portal", sortOrder: 120 },
  { code: "STUDENT_PORTAL", name: "Student portal", description: "Student web portal", sortOrder: 130 },
  { code: "LMS", name: "LMS", description: "Courses, lessons, quizzes", sortOrder: 140 },
  { code: "ANALYTICS", name: "Analytics", description: "School and organisation reports", sortOrder: 150 },
  { code: "AI", name: "AI", description: "AI assistants and OCR", sortOrder: 160 },
  { code: "TRANSPORT", name: "Transport", description: "Vehicles, routes, allocations", sortOrder: 170 },
  { code: "LIBRARY", name: "Library", description: "Books and issues", sortOrder: 180 },
  { code: "HOSTEL", name: "Hostel", description: "Buildings, rooms, beds", sortOrder: 190 },
  { code: "HR", name: "HR", description: "Employees and leave", sortOrder: 200 },
  { code: "PAYROLL", name: "Payroll", description: "Salary runs and payslips", sortOrder: 210 },
];

const PLAN_MODULES: Record<string, string[]> = {
  BASIC: ["STUDENTS", "PARENTS", "ACADEMICS", "ATTENDANCE", "FEES", "IMPORT"],
  STANDARD: [
    "STUDENTS",
    "PARENTS",
    "TEACHERS",
    "STAFF",
    "ACADEMICS",
    "ATTENDANCE",
    "FEES",
    "TIMETABLE",
    "EXAMS",
    "IMPORT",
    "COMMUNICATION",
    "PARENT_PORTAL",
    "STUDENT_PORTAL",
  ],
  PROFESSIONAL: [
    "STUDENTS",
    "PARENTS",
    "TEACHERS",
    "STAFF",
    "ACADEMICS",
    "ATTENDANCE",
    "FEES",
    "TIMETABLE",
    "EXAMS",
    "IMPORT",
    "COMMUNICATION",
    "PARENT_PORTAL",
    "STUDENT_PORTAL",
    "LMS",
    "ANALYTICS",
  ],
  ENTERPRISE: MODULE_CATALOG.map((m) => m.code),
};

export async function seedModuleCatalog() {
  for (const m of MODULE_CATALOG) {
    await prisma.platformModule.upsert({
      where: { moduleCode: m.code },
      create: {
        moduleCode: m.code,
        moduleName: m.name,
        description: m.description,
        sortOrder: m.sortOrder,
      },
      update: {
        moduleName: m.name,
        description: m.description,
        sortOrder: m.sortOrder,
        isActive: true,
      },
    });
  }

  const plans = [
    {
      planCode: "BASIC",
      planName: "Basic",
      planPrice: 9999,
      durationInDays: 365,
      planDescription: "Core SIS for a single campus",
    },
    {
      planCode: "STANDARD",
      planName: "Standard",
      planPrice: 24999,
      durationInDays: 365,
      planDescription: "Growing schools with exams and portals",
    },
    {
      planCode: "PROFESSIONAL",
      planName: "Professional",
      planPrice: 49999,
      durationInDays: 365,
      planDescription: "Advanced schools with LMS and analytics",
    },
    {
      planCode: "ENTERPRISE",
      planName: "Enterprise",
      planPrice: 99999,
      durationInDays: 365,
      planDescription: "Full school operating system",
    },
  ];

  const modules = await prisma.platformModule.findMany();
  const byCode = new Map(modules.map((m) => [m.moduleCode, m]));

  for (const p of plans) {
    const plan = await prisma.plan.upsert({
      where: { planCode: p.planCode },
      create: { ...p, isActive: true, isDeleted: false },
      update: {
        planName: p.planName,
        planDescription: p.planDescription,
        planPrice: p.planPrice,
        durationInDays: p.durationInDays,
        isActive: true,
      },
    });
    const codes = PLAN_MODULES[p.planCode] ?? [];
    for (const code of codes) {
      const mod = byCode.get(code);
      if (!mod) continue;
      await prisma.planModule.upsert({
        where: { planId_moduleId: { planId: plan.id, moduleId: mod.id } },
        create: { planId: plan.id, moduleId: mod.id },
        update: {},
      });
    }
  }
}

export async function activateOrgPlan(input: {
  organizationId: number;
  planId: number;
  durationDays?: number;
  notes?: string;
}) {
  const plan = await prisma.plan.findUnique({ where: { id: input.planId } });
  if (!plan) throw new AppError("Plan not found", 404);
  const days = input.durationDays ?? plan.durationInDays;
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + days);

  await prisma.organizationSubscription.updateMany({
    where: { organizationId: input.organizationId, status: "ACTIVE" },
    data: { status: "CANCELLED" },
  });

  const orgSub = await prisma.organizationSubscription.create({
    data: {
      organizationId: input.organizationId,
      planId: plan.id,
      status: "ACTIVE",
      expiresAt,
      notes: input.notes,
    },
  });

  const schools = await prisma.school.findMany({
    where: { organizationId: input.organizationId },
    select: { id: true },
  });
  for (const school of schools) {
    await prisma.schoolSubscription.updateMany({
      where: { schoolId: school.id, status: "ACTIVE" },
      data: { status: "CANCELLED" },
    });
    await prisma.schoolSubscription.create({
      data: {
        schoolId: school.id,
        planId: plan.id,
        status: "ACTIVE",
        startsAt: new Date(),
        expiresAt,
      },
    });
  }

  return orgSub;
}

export async function ensureOrgEnterpriseSubscription(organizationId: number) {
  const plan = await prisma.plan.findUnique({ where: { planCode: "ENTERPRISE" } });
  if (!plan) return;
  const existing = await prisma.organizationSubscription.findFirst({
    where: { organizationId, status: "ACTIVE" },
  });
  if (existing) return existing;
  return activateOrgPlan({
    organizationId,
    planId: plan.id,
    durationDays: 3650,
    notes: "Legacy auto Enterprise grant",
  });
}

export async function ensureSchoolSubscription(schoolId: number, organizationId: number) {
  const orgSub = await prisma.organizationSubscription.findFirst({
    where: { organizationId, status: "ACTIVE" },
    include: { plan: true },
  });
  const plan =
    orgSub?.plan ??
    (await prisma.plan.findUnique({ where: { planCode: "ENTERPRISE" } }));
  if (!plan) return;
  const existing = await prisma.schoolSubscription.findFirst({
    where: { schoolId, status: "ACTIVE" },
  });
  if (existing) return existing;
  const expiresAt = orgSub?.expiresAt ?? new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000);
  return prisma.schoolSubscription.create({
    data: {
      schoolId,
      planId: plan.id,
      status: "ACTIVE",
      startsAt: new Date(),
      expiresAt,
    },
  });
}

export async function resolveEnabledModules(input: {
  organizationId?: number | null;
  schoolId?: number | null;
}): Promise<string[]> {
  if (config.isDev && !input.schoolId && !input.organizationId) {
    return MODULE_CATALOG.map((m) => m.code);
  }

  let planId: number | null = null;

  if (input.schoolId) {
    const schoolSub = await prisma.schoolSubscription.findFirst({
      where: { schoolId: input.schoolId, status: "ACTIVE", expiresAt: { gte: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    planId = schoolSub?.planId ?? null;
    if (!planId) {
      const school = await prisma.school.findUnique({ where: { id: input.schoolId } });
      if (school) {
        const orgSub = await prisma.organizationSubscription.findFirst({
          where: {
            organizationId: school.organizationId,
            status: "ACTIVE",
            expiresAt: { gte: new Date() },
          },
          orderBy: { createdAt: "desc" },
        });
        planId = orgSub?.planId ?? null;
      }
    }
  } else if (input.organizationId) {
    const orgSub = await prisma.organizationSubscription.findFirst({
      where: {
        organizationId: input.organizationId,
        status: "ACTIVE",
        expiresAt: { gte: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    planId = orgSub?.planId ?? null;
  }

  if (!planId) {
    return config.isDev ? MODULE_CATALOG.map((m) => m.code) : (PLAN_MODULES.BASIC ?? []);
  }

  const planModules = await prisma.planModule.findMany({
    where: { planId },
    include: { module: true },
  });
  const enabled = new Set(planModules.filter((pm) => pm.module.isActive).map((pm) => pm.module.moduleCode));

  if (input.schoolId) {
    const overrides = await prisma.schoolModuleOverride.findMany({
      where: { schoolId: input.schoolId },
      include: { module: true },
    });
    for (const o of overrides) {
      if (o.enabled) enabled.add(o.module.moduleCode);
      else enabled.delete(o.module.moduleCode);
    }
  }

  return Array.from(enabled);
}

/**
 * `resolveEnabledModules` for many schools of one organization at once, with a fixed
 * number of queries. Same precedence: school plan, then org plan, then overrides.
 */
export async function resolveModulesForSchools(
  organizationId: number,
  schoolIds: number[],
): Promise<Map<number, Set<string>>> {
  const now = new Date();
  const active = { status: "ACTIVE" as const, expiresAt: { gte: now } };
  const [schoolSubs, orgSub, overrides] = await Promise.all([
    prisma.schoolSubscription.findMany({
      where: { schoolId: { in: schoolIds }, ...active },
      orderBy: { createdAt: "desc" },
      select: { schoolId: true, planId: true },
    }),
    prisma.organizationSubscription.findFirst({
      where: { organizationId, ...active },
      orderBy: { createdAt: "desc" },
      select: { planId: true },
    }),
    prisma.schoolModuleOverride.findMany({
      where: { schoolId: { in: schoolIds } },
      select: { schoolId: true, enabled: true, module: { select: { moduleCode: true } } },
    }),
  ]);

  const planOf = new Map<number, number>();
  for (const sub of schoolSubs) if (!planOf.has(sub.schoolId)) planOf.set(sub.schoolId, sub.planId);
  if (orgSub) for (const id of schoolIds) if (!planOf.has(id)) planOf.set(id, orgSub.planId);

  const planModules = await prisma.planModule.findMany({
    where: { planId: { in: [...new Set(planOf.values())] }, module: { isActive: true } },
    select: { planId: true, module: { select: { moduleCode: true } } },
  });
  const codesOfPlan = new Map<number, string[]>();
  for (const pm of planModules) {
    codesOfPlan.set(pm.planId, [...(codesOfPlan.get(pm.planId) ?? []), pm.module.moduleCode]);
  }

  const noPlan = config.isDev ? MODULE_CATALOG.map((m) => m.code) : (PLAN_MODULES.BASIC ?? []);
  const result = new Map<number, Set<string>>();
  for (const id of schoolIds) {
    const planId = planOf.get(id);
    result.set(id, new Set(planId === undefined ? noPlan : (codesOfPlan.get(planId) ?? [])));
  }
  for (const o of overrides) {
    // Without a plan the single-school resolver ignores overrides too.
    if (!planOf.has(o.schoolId)) continue;
    const set = result.get(o.schoolId)!;
    if (o.enabled) set.add(o.module.moduleCode);
    else set.delete(o.module.moduleCode);
  }
  return result;
}

function toSchoolId(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Resolve the school an entitlement check should be evaluated against.
 *
 * This has to name the *same* school the handler will act on. Preferring the query
 * string let a caller pass `?schoolId=<a school on a richer plan>` while the handler
 * used `body.schoolId`, unlocking any gated module for their own school. Where both
 * are present they must agree; a mismatch is rejected rather than silently resolved.
 */
export function extractSchoolId(req: Request): number | null {
  const fromBody = toSchoolId(req.body?.schoolId);
  const fromQuery = toSchoolId(req.query.schoolId);
  if (fromBody !== null && fromQuery !== null && fromBody !== fromQuery) {
    throw new AppError("Conflicting schoolId in query and body", 400);
  }
  return fromBody ?? fromQuery ?? toSchoolId(req.params.schoolId) ?? req.user?.schoolId ?? null;
}

export function requireModule(...codes: string[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (req.user?.isSuperAdmin) return next();
      const schoolId = extractSchoolId(req);
      const modules = await resolveEnabledModules({
        organizationId: req.user?.organizationId,
        schoolId,
      });
      const ok = codes.every((c) => modules.includes(c));
      if (!ok) {
        return next(
          new AppError(`Module not enabled: ${codes.filter((c) => !modules.includes(c)).join(", ")}`, 403),
        );
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
