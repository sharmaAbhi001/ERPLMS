import { Router } from "express";
import { asyncHandler, rateLimit } from "../../common";
import { feeWebhook } from "../fees/online-fees";
import { planWebhook } from "../billing/razorpay-webhook";

/** Called by Razorpay, not by a signed-in person. Each handler checks the signature itself. */
const router = Router();
const limit = rateLimit({ windowMs: 60_000, max: 300, key: (req) => `razorpay:${req.ip}` });
router.post("/razorpay/fees/:schoolId", limit, asyncHandler(feeWebhook));
router.post("/razorpay/plans", limit, asyncHandler(planWebhook));
export const paymentsRoutes = router;
