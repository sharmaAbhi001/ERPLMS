import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  forgotPasswordRateLimit,
  loginRateLimit,
  otpVerifyRateLimit,
  refreshRateLimit,
} from "../../common";
import { authController } from "./auth.controller";

const router = Router();

router.post("/login", loginRateLimit(), asyncHandler(authController.login));
router.post("/refresh", refreshRateLimit(), asyncHandler(authController.refresh));
router.post("/logout", asyncHandler(authController.logout));
// Password reset: request a code -> verify it -> set the new password.
router.post("/forgot-password", forgotPasswordRateLimit(), asyncHandler(authController.forgotPassword));
router.post("/forgot-password/verify", otpVerifyRateLimit(), asyncHandler(authController.verifyResetOtp));
router.post("/reset-password", otpVerifyRateLimit(), asyncHandler(authController.resetPassword));
router.get("/me", authenticate, asyncHandler(authController.me));
router.patch("/me", authenticate, asyncHandler(authController.updateMe));
router.post("/context", authenticate, asyncHandler(authController.setContext));
router.get("/sessions", authenticate, asyncHandler(authController.sessions));
router.delete("/sessions", authenticate, asyncHandler(authController.revokeOtherSessions));
router.delete("/sessions/:id", authenticate, asyncHandler(authController.revokeSession));

export const authRoutes = router;
