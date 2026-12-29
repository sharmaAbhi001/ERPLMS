import { Router, type Request } from "express";
import { asyncHandler, authenticate, denyPortalRoles, requireAnyPermission, requireModule, requirePermission, sendSuccess } from "../../common";
import { applyLateFees, getLateFeeRule, lateFeesOf, saveLateFeeRule, waiveLateFees } from "./late-fees";
import { createDiscount, findSiblings, giveDiscount, listDiscounts, retireDiscount, stopDiscount } from "./discounts";
import { confirmOnlinePayment, getPaymentAccount, onlineStatus, savePaymentAccount, startOnlinePayment } from "./online-fees";
import { assertEnrollmentReadable, assertSchoolAccess, parseId } from "../../common/schoolAccess";

/** Late fees, discounts and online payment. Mounted under /fees. */
const router = Router();
const q = (req: Request, name: string) => parseId(typeof req.query[name] === "string" ? (req.query[name] as string) : undefined);
const read = [authenticate, denyPortalRoles, requirePermission("school.fees.read"), requireModule("FEES")];
const manage = [authenticate, denyPortalRoles, requirePermission("school.fees.manage"), requireModule("FEES")];
const owner = [authenticate, denyPortalRoles, requirePermission("org.schools.manage"), requireModule("FEES")];
const family = [authenticate, requireAnyPermission("school.fees.read", "school.fees.read.own"), requireModule("FEES")];

router.get("/late-fee", ...read, asyncHandler(async (req, res) => sendSuccess(res, await getLateFeeRule(req.user!, q(req, "schoolId")), "Late fee")));
router.get("/late-fee/student", ...read, asyncHandler(async (req, res) => {
  const enrollmentId = q(req, "enrollmentId");
  await assertEnrollmentReadable(req.user!, enrollmentId, q(req, "schoolId"), ["school.fees.read"]);
  return sendSuccess(res, { amount: (await lateFeesOf([enrollmentId])).get(enrollmentId) ?? 0 }, "Late fee");
}));
router.put("/late-fee", ...manage, asyncHandler(async (req, res) => sendSuccess(res, await saveLateFeeRule(req.user!, req.body), "Late fee saved")));
router.post("/late-fee/apply", ...manage, asyncHandler(async (req, res) => {
  const schoolId = parseId(String(req.body?.schoolId ?? ""));
  await assertSchoolAccess(req.user!, schoolId);
  return sendSuccess(res, { charged: await applyLateFees(schoolId) }, "Late fees updated");
}));
router.post("/late-fee/remove", ...manage, asyncHandler(async (req, res) => sendSuccess(res, await waiveLateFees(req.user!, req.body), "Late fee removed")));

router.get("/discounts", ...read, asyncHandler(async (req, res) => sendSuccess(res, await listDiscounts(req.user!, q(req, "schoolId"), q(req, "academicYearId")), "Discounts")));
router.get("/discounts/siblings", ...read, asyncHandler(async (req, res) => sendSuccess(res, await findSiblings(req.user!, q(req, "schoolId"), q(req, "academicYearId")), "Brothers and sisters")));
router.post("/discounts", ...manage, asyncHandler(async (req, res) => sendSuccess(res, await createDiscount(req.user!, req.body), "Discount added", 201)));
router.delete("/discounts/:id", ...manage, asyncHandler(async (req, res) => sendSuccess(res, await retireDiscount(req.user!, parseId(req.params.id)), "Discount deleted")));
router.post("/discounts/:id/students", ...manage, asyncHandler(async (req, res) => sendSuccess(res, await giveDiscount(req.user!, parseId(req.params.id), req.body), "Discount given", 201)));
router.delete("/student-discounts/:id", ...manage, asyncHandler(async (req, res) => sendSuccess(res, await stopDiscount(req.user!, parseId(req.params.id)), "Discount stopped")));

router.get("/online/account", ...owner, asyncHandler(async (req, res) => sendSuccess(res, await getPaymentAccount(req.user!, q(req, "schoolId")), "Online payment")));
router.put("/online/account", ...owner, asyncHandler(async (req, res) => sendSuccess(res, await savePaymentAccount(req.user!, req.body), "Online payment saved")));
router.get("/online/status", ...family, asyncHandler(async (req, res) => sendSuccess(res, await onlineStatus(req.user!, q(req, "schoolId"), q(req, "enrollmentId")), "Online payment")));
router.post("/online/order", ...family, asyncHandler(async (req, res) => sendSuccess(res, await startOnlinePayment(req.user!, req.body), "Payment started", 201)));
router.post("/online/confirm", ...family, asyncHandler(async (req, res) => sendSuccess(res, await confirmOnlinePayment(req.user!, req.body), "Payment received")));

export const feeRulesRoutes = router;
