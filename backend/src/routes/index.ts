import { Router } from "express";
import { asyncHandler, authenticate, denyPortalRoles } from "../common";
import { redisHealth } from "../infrastructure/redis/redis.client";
import { authRoutes } from "../modules/auth";
import { usersRoutes } from "../modules/users";
import { rbacRoutes } from "../modules/rbac";
import { plansRoutes } from "../modules/plans";
import { schoolsRoutes } from "../modules/schools";
import { academicsRoutes } from "../modules/academics";
import { studentsRoutes } from "../modules/students";
import { teachersRoutes } from "../modules/teachers";
import { parentsRoutes } from "../modules/parents";
import { staffRoutes } from "../modules/staff";
import { subjectsRoutes } from "../modules/subjects";
import { timetableRoutes } from "../modules/timetable";
import { attendanceRoutes } from "../modules/attendance";
import { feesRoutes } from "../modules/fees";
import { feeRulesRoutes } from "../modules/fees/fee-rules.routes";
import { paymentsRoutes } from "../modules/payments/payments.routes";
import { calendarRoutes } from "../modules/calendar/calendar.routes";
import { documentsRoutes } from "../modules/documents/documents.routes";
import { yearMoveRoutes } from "../modules/year-move/year-move.routes";
import { examsRoutes } from "../modules/exams";
import { organizationsRoutes } from "../modules/organizations";
import { entitlementsRoutes } from "../modules/entitlements";
import { billingRoutes } from "../modules/billing";
import { dashboardRoutes } from "../modules/dashboard";
import { orgReportsRoutes } from "../modules/org-reports";
import { importsRoutes } from "../modules/imports";
import { noticesRoutes } from "../modules/notices";
import { lmsRoutes } from "../modules/lms";
import { aiRoutes } from "../modules/ai";
import { operationsRoutes } from "../modules/operations";
import { portalRoutes } from "../modules/portal";
import { meRoutes } from "../modules/me/me.routes";

export const apiRouter = Router();

apiRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    const redis = await redisHealth();
    res.json({ status: "ok", redis });
  }),
);

/**
 * Staff-only surfaces. `authenticate` has to run first because `denyPortalRoles`
 * reads `req.user`; the routers re-run `authenticate` internally so each stays
 * usable on its own, which is cheap and keeps the guard impossible to forget.
 *
 * Student and parent accounts read their own records through /api/portal and the
 * self-service routes (`/api/fees/me`), never through these school-wide
 * directories and registers.
 */
const staffOnly = [authenticate, denyPortalRoles] as const;

apiRouter.use("/auth", authRoutes);
apiRouter.use("/organizations", organizationsRoutes);
apiRouter.use("/billing", billingRoutes);
apiRouter.use("/users", ...staffOnly, usersRoutes);
apiRouter.use("/rbac", ...staffOnly, rbacRoutes);
apiRouter.use("/plans", ...staffOnly, plansRoutes);
apiRouter.use("/entitlements", entitlementsRoutes);
apiRouter.use("/dashboard", ...staffOnly, dashboardRoutes);
/** Read-only school comparison figures for the organization portal. */
apiRouter.use("/org-reports", ...staffOnly, orgReportsRoutes);
apiRouter.use("/schools", ...staffOnly, schoolsRoutes);
apiRouter.use("/academics", ...staffOnly, academicsRoutes);
apiRouter.use("/students", ...staffOnly, studentsRoutes);
apiRouter.use("/teachers", ...staffOnly, teachersRoutes);
apiRouter.use("/parents", ...staffOnly, parentsRoutes);
apiRouter.use("/staff", ...staffOnly, staffRoutes);
apiRouter.use("/subjects", ...staffOnly, subjectsRoutes);
apiRouter.use("/timetable", ...staffOnly, timetableRoutes);
apiRouter.use("/attendance", ...staffOnly, attendanceRoutes);
apiRouter.use("/fees", feeRulesRoutes);
apiRouter.use("/fees", feesRoutes);
apiRouter.use("/payments", paymentsRoutes);
apiRouter.use("/calendar", calendarRoutes);
apiRouter.use("/documents", documentsRoutes);
apiRouter.use("/year-move", ...staffOnly, yearMoveRoutes);
apiRouter.use("/exams", ...staffOnly, examsRoutes);
apiRouter.use("/imports", ...staffOnly, importsRoutes);
apiRouter.use("/notices", noticesRoutes);
apiRouter.use("/lms", lmsRoutes);
apiRouter.use("/ai", aiRoutes);
apiRouter.use("/ops", ...staffOnly, operationsRoutes);
apiRouter.use("/portal", portalRoutes);
/** Self-service for everyone signed in: my timetable, payslips, leave, books. */
apiRouter.use("/me", meRoutes);
