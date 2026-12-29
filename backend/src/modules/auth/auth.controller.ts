import type { Request, Response } from "express";
import { parseDurationToMs, sendSuccess } from "../../common";
import { config } from "../../config";
import { authService } from "./auth.service";

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: !config.isDev,
    sameSite: "lax" as const,
    path: "/api/auth",
    maxAge: parseDurationToMs(config.jwt.refreshExpiresIn),
  };
}

export class AuthController {
  login = async (req: Request, res: Response) => {
    const result = await authService.login(req.body);
    res.cookie("refreshToken", result.refreshToken, refreshCookieOptions());
    return sendSuccess(
      res,
      {
        accessToken: result.accessToken,
        user: result.user,
      },
      "Logged in",
    );
  };

  refresh = async (req: Request, res: Response) => {
    const refreshToken =
      (req.cookies?.refreshToken as string | undefined) ??
      (req.body?.refreshToken as string | undefined);
    const accessHeader = req.headers.authorization;
    const presentedAccess =
      accessHeader?.startsWith("Bearer ") ? accessHeader.slice(7) : undefined;
    const result = await authService.refresh(refreshToken, presentedAccess);
    if (result.refreshToken) {
      res.cookie("refreshToken", result.refreshToken, refreshCookieOptions());
    }
    return sendSuccess(
      res,
      {
        accessToken: result.accessToken,
        user: result.user,
      },
      "Token refreshed",
    );
  };

  logout = async (req: Request, res: Response) => {
    const refreshToken =
      (req.cookies?.refreshToken as string | undefined) ??
      (req.body?.refreshToken as string | undefined);
    await authService.logout(refreshToken);
    res.clearCookie("refreshToken", { path: "/api/auth" });
    return sendSuccess(res, { ok: true }, "Logged out");
  };

  me = async (req: Request, res: Response) => {
    const user = await authService.me(req.user!.id, {
      academicYearId: req.user!.academicYearId,
      schoolId: req.user!.schoolId,
      organizationId: req.user!.organizationId,
    });
    return sendSuccess(res, user, "Current user");
  };

  updateMe = async (req: Request, res: Response) => {
    const user = await authService.updateMe(req.user!.id, req.body, {
      academicYearId: req.user!.academicYearId,
      schoolId: req.user!.schoolId,
      organizationId: req.user!.organizationId,
    });
    return sendSuccess(res, user, "Profile updated");
  };

  setContext = async (req: Request, res: Response) => {
    const result = await authService.setContext(req.user!.id, req.body, req.user!.organizationId, req.user!.sessionId);
    return sendSuccess(res, result, "Context updated");
  };

  forgotPassword = async (req: Request, res: Response) => {
    const data = await authService.forgotPassword(req.body);
    return sendSuccess(res, data, "If the account exists, a reset code has been emailed");
  };

  verifyResetOtp = async (req: Request, res: Response) => {
    const data = await authService.verifyResetOtp(req.body);
    return sendSuccess(res, data, "Code verified");
  };

  resetPassword = async (req: Request, res: Response) => {
    const data = await authService.resetPassword(req.body);
    return sendSuccess(res, data, "Password updated");
  };

  sessions = async (req: Request, res: Response) => {
    const data = await authService.listSessions(req.user!.id, req.cookies?.refreshToken as string | undefined);
    return sendSuccess(res, data, "Sessions");
  };

  revokeOtherSessions = async (req: Request, res: Response) => {
    const data = await authService.revokeOtherSessions(req.user!.id, req.cookies?.refreshToken as string | undefined);
    return sendSuccess(res, data, "Other sessions ended");
  };

  revokeSession = async (req: Request, res: Response) => {
    const data = await authService.revokeSession(req.user!.id, Number(req.params.id));
    return sendSuccess(res, data, "Session revoked");
  };
}

export const authController = new AuthController();
