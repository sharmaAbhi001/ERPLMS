import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requireAnyPermission,
  requirePermission,
  requireModule,
  requireSuperAdmin,
  sendSuccess,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { getUserOrgId } from "../../common/tenant";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheKeys,
} from "../../infrastructure/cache";

import type { AuthUser } from "../../types/express";
import {
  SCOPES,
  hasAnyAccess,
  hasWideAccess,
  resolveSectionScope,
  sectionWhere,
} from "../../common/sectionScope";

class DashboardController {
  school = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = req.query.academicYearId ? Number(req.query.academicYearId) : undefined;
    await assertSchoolAccess(req.user!, schoolId);
    const user = req.user!;

    // Teachers (only `.assigned` codes) get a dashboard of their own sections, built
    // fresh per user. Everyone else shares the cached school-wide figures.
    if (!hasWideAccess(user, SCOPES.studentsRead) && user.permissions.includes(SCOPES.studentsRead.assigned)) {
      const data = await this.scopedSchool(user, schoolId, academicYearId);
      return sendSuccess(res, data, "School dashboard");
    }

    const cached = await cacheGetOrSet(
      cacheKeys.dashboard(schoolId, academicYearId),
      CACHE_TTL.dashboard,
      async () => {
        const yearFilter = academicYearId ? { academicYearId } : {};

        const [
          studentCount,
          teacherCount,
          classCount,
          dues,
          payments,
          attendanceRows,
          unpublished,
          importJobs,
        ] = await Promise.all([
          prisma.studentEnrollment.count({
            where: { schoolId, status: "ACTIVE", ...yearFilter },
          }),
          prisma.teacher.count({ where: { schoolId } }),
          prisma.class.count({ where: { schoolId } }),
          prisma.feeDue.findMany({
            where: {
              schoolId,
              studentEnrollment: yearFilter.academicYearId ? { academicYearId } : undefined,
            },
            select: { amountDue: true, amountPaid: true, concessionAmount: true, status: true },
          }),
          prisma.feePayment.aggregate({
            where: {
              schoolId,
              ...(academicYearId ? { studentEnrollment: { academicYearId } } : {}),
            },
            _sum: { amount: true },
          }),
          prisma.attendanceRow.groupBy({
            by: ["status"],
            where: {
              attendanceSession: { schoolId, ...yearFilter },
            },
            _count: { _all: true },
          }),
          prisma.examResult.count({
            where: { schoolId, resultStatus: { in: ["PENDING", "GRADED"] } },
          }),
          prisma.importJob.findMany({
            where: { schoolId },
            orderBy: { createdAt: "desc" },
            take: 5,
          }),
        ]);

        const totalDue = dues.reduce((s, d) => s + Number(d.amountDue), 0);
        const totalPaid = dues.reduce((s, d) => s + Number(d.amountPaid), 0);
        const totalConc = dues.reduce((s, d) => s + Number(d.concessionAmount), 0);
        const present = attendanceRows.find((r) => r.status === "PRESENT")?._count._all ?? 0;
        const attendanceTotal = attendanceRows.reduce((s, r) => s + r._count._all, 0);
        const attendancePct = attendanceTotal
          ? Math.round((present / attendanceTotal) * 100)
          : null;

        return {
          studentCount,
          teacherCount,
          classCount,
          fees: {
            totalDue,
            totalPaid,
            outstanding: Math.max(0, totalDue - totalPaid - totalConc),
            collected: Number(payments._sum.amount ?? 0),
          },
          attendancePct,
          unpublishedResults: unpublished,
          recentImports: importJobs,
        };
      },
    );

    // Money is its own permission family: hide it from staff without fee access.
    const data = {
      ...cached,
      scope: "school" as const,
      fees: hasAnyAccess(user, SCOPES.feesRead) ? cached.fees : null,
    };
    return sendSuccess(res, data, "School dashboard");
  };

  /** Dashboard limited to the caller's assigned sections (teacher view). */
  private async scopedSchool(user: AuthUser, schoolId: number, academicYearId?: number) {
    const scope = await resolveSectionScope(user, schoolId, SCOPES.studentsRead, academicYearId);
    const sections = scope.all ? [] : scope.sections;
    const enrollmentWhere = { schoolId, status: "ACTIVE" as const, ...sectionWhere(scope, { withYear: true }) };
    const classIds = Array.from(new Set(sections.map((s) => s.classId)));

    const [studentCount, attendanceRows, unpublished, sectionRows] = await Promise.all([
      prisma.studentEnrollment.count({ where: enrollmentWhere }),
      prisma.attendanceRow.groupBy({
        by: ["status"],
        where: { attendanceSession: { schoolId, ...sectionWhere(scope, { withYear: true }) } },
        _count: { _all: true },
      }),
      prisma.examResult.count({
        where: {
          schoolId,
          resultStatus: { in: ["PENDING", "GRADED"] },
          submission: { studentEnrollment: sectionWhere(scope, { withYear: true }) },
        },
      }),
      prisma.section.findMany({
        where: { id: { in: sections.map((s) => s.sectionId) } },
        select: { id: true, sectionName: true, class: { select: { id: true, className: true } } },
      }),
    ]);

    // Fees only for sections where this teacher is the class teacher.
    let fees: { totalDue: number; totalPaid: number; outstanding: number; collected: number } | null = null;
    if (hasAnyAccess(user, SCOPES.feesRead)) {
      const feeScope = await resolveSectionScope(user, schoolId, SCOPES.feesRead, academicYearId);
      if (feeScope.all || feeScope.sections.length) {
        const feeEnrollment = sectionWhere(feeScope, { withYear: true });
        const [dues, paid] = await Promise.all([
          prisma.feeDue.findMany({
            where: { schoolId, studentEnrollment: feeEnrollment },
            select: { amountDue: true, amountPaid: true, concessionAmount: true },
          }),
          prisma.feePayment.aggregate({
            where: { schoolId, studentEnrollment: feeEnrollment },
            _sum: { amount: true },
          }),
        ]);
        const totalDue = dues.reduce((s, d) => s + Number(d.amountDue), 0);
        const totalPaid = dues.reduce((s, d) => s + Number(d.amountPaid), 0);
        const totalConc = dues.reduce((s, d) => s + Number(d.concessionAmount), 0);
        fees = {
          totalDue,
          totalPaid,
          outstanding: Math.max(0, totalDue - totalPaid - totalConc),
          collected: Number(paid._sum.amount ?? 0),
        };
      }
    }

    const present = attendanceRows.find((r) => r.status === "PRESENT")?._count._all ?? 0;
    const attendanceTotal = attendanceRows.reduce((s, r) => s + r._count._all, 0);
    const classTeacherOf = scope.all
      ? []
      : await prisma.classTeacherAssignment.findMany({
          where: {
            schoolId,
            teacher: { userId: user.id },
            ...(academicYearId ? { academicYearId } : {}),
          },
          select: { sectionId: true },
        });
    const ctSections = new Set(classTeacherOf.map((c) => c.sectionId));

    return {
      scope: "assigned" as const,
      studentCount,
      teacherCount: null,
      classCount: classIds.length,
      fees,
      attendancePct: attendanceTotal ? Math.round((present / attendanceTotal) * 100) : null,
      unpublishedResults: unpublished,
      recentImports: [],
      myClasses: sectionRows.map((sec) => ({
        classId: sec.class.id,
        className: sec.class.className,
        sectionId: sec.id,
        sectionName: sec.sectionName,
        isClassTeacher: ctSections.has(sec.id),
      })),
    };
  }

  org = async (req: Request, res: Response) => {
    const orgId = req.user!.isSuperAdmin
      ? Number(req.query.organizationId ?? req.user!.organizationId)
      : getUserOrgId(req.user!);
    const data = await cacheGetOrSet(
      cacheKeys.orgDashboard(orgId),
      CACHE_TTL.dashboard,
      async () => {
        const schools = await prisma.school.findMany({
          where: { organizationId: orgId },
          include: {
            _count: { select: { students: true, teachers: true, academicYears: true } },
          },
        });
        const schoolIds = schools.map((s) => s.id);
        const dues = await prisma.feeDue.groupBy({
          by: ["schoolId"],
          where: { schoolId: { in: schoolIds } },
          _sum: { amountDue: true, amountPaid: true, concessionAmount: true },
        });
        const bySchool = new Map(dues.map((d) => [d.schoolId, d]));
        return {
          schools: schools.map((s) => {
            const f = bySchool.get(s.id);
            const due = Number(f?._sum.amountDue ?? 0);
            const paid = Number(f?._sum.amountPaid ?? 0);
            const conc = Number(f?._sum.concessionAmount ?? 0);
            return {
              id: s.id,
              schoolName: s.schoolName,
              schoolCode: s.schoolCode,
              students: s._count.students,
              teachers: s._count.teachers,
              sessions: s._count.academicYears,
              outstanding: Math.max(0, due - paid - conc),
            };
          }),
        };
      },
    );
    return sendSuccess(res, data, "Organization dashboard");
  };

  platform = async (_req: Request, res: Response) => {
    const data = await cacheGetOrSet(
      cacheKeys.platformDashboard(),
      CACHE_TTL.dashboard,
      async () => {
        const [orgs, schools, users, audits] = await Promise.all([
          prisma.organization.count(),
          prisma.school.count(),
          prisma.user.count(),
          prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
        ]);
        return { orgs, schools, users, recentAudit: audits };
      },
    );
    return sendSuccess(res, data, "Platform dashboard");
  };

  analytics = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const academicYearId = req.query.academicYearId ? Number(req.query.academicYearId) : undefined;
    const data = await cacheGetOrSet(
      cacheKeys.analytics(schoolId, academicYearId),
      CACHE_TTL.dashboard,
      async () => {
        const yearFilter = academicYearId ? { academicYearId } : {};

        const [classes, enrollmentCounts, sessions, dues, payments] = await Promise.all([
          prisma.class.findMany({
            where: { schoolId },
            select: { id: true, className: true },
            orderBy: { id: "asc" },
          }),
          prisma.studentEnrollment.groupBy({
            by: ["classId"],
            where: { schoolId, status: "ACTIVE", ...yearFilter },
            _count: { _all: true },
          }),
          prisma.attendanceSession.findMany({
            where: { schoolId, ...yearFilter },
            select: { id: true, classId: true },
          }),
          prisma.feeDue.findMany({
            where: {
              schoolId,
              ...(academicYearId ? { studentEnrollment: { academicYearId } } : {}),
            },
            select: {
              amountDue: true,
              amountPaid: true,
              concessionAmount: true,
              studentEnrollment: { select: { classId: true } },
            },
          }),
          prisma.feePayment.findMany({
            where: {
              schoolId,
              ...(academicYearId ? { studentEnrollment: { academicYearId } } : {}),
            },
            select: { amount: true, paidAt: true },
          }),
        ]);

        const studentsByClass = new Map(enrollmentCounts.map((r) => [r.classId, r._count._all]));
        const sessionById = new Map(sessions.map((s) => [s.id, s.classId]));
        const attStats = new Map<number, { present: number; total: number }>();
        const sessionIds = sessions.map((s) => s.id);
        for (let i = 0; i < sessionIds.length; i += 1000) {
          const chunk = sessionIds.slice(i, i + 1000);
          const grouped = await prisma.attendanceRow.groupBy({
            by: ["attendanceSessionId", "status"],
            where: { attendanceSessionId: { in: chunk } },
            _count: { _all: true },
          });
          for (const row of grouped) {
            const classId = sessionById.get(row.attendanceSessionId);
            if (classId == null) continue;
            const cur = attStats.get(classId) ?? { present: 0, total: 0 };
            cur.total += row._count._all;
            if (row.status === "PRESENT") cur.present += row._count._all;
            attStats.set(classId, cur);
          }
        }

        const feeStats = new Map<number, { due: number; paid: number; concession: number }>();
        for (const d of dues) {
          const classId = d.studentEnrollment.classId;
          const cur = feeStats.get(classId) ?? { due: 0, paid: 0, concession: 0 };
          cur.due += Number(d.amountDue);
          cur.paid += Number(d.amountPaid);
          cur.concession += Number(d.concessionAmount);
          feeStats.set(classId, cur);
        }

        const monthMap = new Map<string, number>();
        for (const p of payments) {
          const dt = new Date(p.paidAt);
          const periodKey = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
          monthMap.set(periodKey, (monthMap.get(periodKey) ?? 0) + Number(p.amount));
        }

        const attendanceByClass = classes.map((cls) => {
          const att = attStats.get(cls.id);
          return {
            classId: cls.id,
            className: cls.className,
            students: studentsByClass.get(cls.id) ?? 0,
            attendancePct: att && att.total ? Math.round((att.present / att.total) * 100) : null,
          };
        });

        const feesByClass = classes.map((cls) => {
          const f = feeStats.get(cls.id) ?? { due: 0, paid: 0, concession: 0 };
          return {
            classId: cls.id,
            className: cls.className,
            due: Math.round(f.due * 100) / 100,
            paid: Math.round(f.paid * 100) / 100,
            outstanding: Math.max(0, Math.round((f.due - f.paid - f.concession) * 100) / 100),
          };
        });

        const collectionByMonth = [...monthMap.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([periodKey, collected]) => {
            const [y, m] = periodKey.split("-").map(Number);
            const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            });
            return { periodKey, label, collected: Math.round(collected * 100) / 100 };
          });

        return { attendanceByClass, feesByClass, collectionByMonth };
      },
    );
    return sendSuccess(res, data, "School analytics");
  };
}

const c = new DashboardController();
const router = Router();
router.get(
  "/school",
  authenticate,
  requireAnyPermission(
    "school.academics.read",
    "school.students.read.assigned",
    "school.fees.manage",
    "org.schools.read",
  ),
  asyncHandler(c.school),
);
router.get(
  "/org",
  authenticate,
  requirePermission("org.schools.read"),
  asyncHandler(c.org),
);
router.get("/platform", authenticate, requireSuperAdmin, asyncHandler(c.platform));
router.get(
  "/analytics",
  authenticate,
  requirePermission("school.analytics.read"),
  requireModule("ANALYTICS"),
  asyncHandler(c.analytics),
);

export const dashboardRoutes = router;
