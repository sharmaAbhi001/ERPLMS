import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  denyPortalRoles,
  requireAnyPermission,
  requirePermission,
  requireModule,
} from "../../common";
import { feesController } from "./fees.controller";

const router = Router();

/**
 * Every fee route except `/me` is a staff surface: the registers, reports and the
 * payment board all span the whole school. `denyPortalRoles` keeps student and
 * parent accounts out of them regardless of how a tenant edits the RBAC matrix.
 */
const staff = [authenticate, denyPortalRoles] as const;

router.get(
  "/settings",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.getSettings),
);
router.patch(
  "/settings",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.updateSettings),
);

router.get(
  "/reports/summary",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.reportSummary),
);
router.get(
  "/reports/payments",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.reportPayments),
);
router.get(
  "/reports/aging",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.reportAging),
);
router.get(
  "/reports/overdue",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.reportOverdue),
);
router.post(
  "/reminders",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.sendReminders),
);

// ── Class fee structures (session-scoped plans) ──────────────────────
router.get(
  "/class-structures",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.listClassStructures),
);
router.get(
  "/class-structures/one",
  ...staff,
  requirePermission("school.fees.read"),
  requireModule("FEES"),
  asyncHandler(feesController.getClassStructure),
);
router.put(
  "/class-structures",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.upsertClassStructure),
);
router.post(
  "/assignments/backfill",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.backfillAssignments),
);

// ── Payment board + payments ─────────────────────────────────────────
router.get(
  "/payments/board",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.paymentBoard),
);
router.get(
  "/payments/history",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.paymentHistory),
);
router.get(
  "/payments/:id/receipt",
  ...staff,
  requireAnyPermission("school.fees.read", "school.fees.read.assigned"),
  requireModule("FEES"),
  asyncHandler(feesController.getReceipt),
);
router.post(
  "/payments",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.recordPayment),
);
router.post(
  "/payments/exam",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.recordExamPayment),
);
// Self-service: resolves the caller's own (or their children's) enrollments and
// nothing else -- see FeesService.resolveMyEnrollments.
router.get(
  "/me",
  authenticate,
  requireAnyPermission("school.fees.read", "school.fees.read.own"),
  requireModule("FEES"),
  asyncHandler(feesController.myFees),
);
router.post(
  "/concessions",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.applyConcession),
);
router.post(
  "/refunds",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.applyRefund),
);

// ── Legacy categories / invoices ─────────────────────────────────────
router.get(
  "/categories",
  ...staff,
  requirePermission("school.fees.read"),
  requireModule("FEES"),
  asyncHandler(feesController.listCategories),
);
router.post(
  "/categories",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.createCategory),
);
router.post(
  "/structures",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.createLegacyStructure),
);
router.get(
  "/invoices",
  ...staff,
  requirePermission("school.fees.read"),
  requireModule("FEES"),
  asyncHandler(feesController.listInvoices),
);
router.post(
  "/invoices",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.createInvoice),
);
router.patch(
  "/invoices/:id/pay",
  ...staff,
  requirePermission("school.fees.manage"),
  requireModule("FEES"),
  asyncHandler(feesController.markInvoicePaid),
);

export const feesRoutes = router;
