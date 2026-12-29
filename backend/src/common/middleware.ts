import type { NextFunction, Response } from "express";
import { AppError } from "./AppError";
import { verifyAccessToken } from "./jwt";
import type { AuthUser } from "../types/express";
import { isPortalActor, type AccessLevel } from "./rbac";

const LEVEL_RANK: Record<AccessLevel, number> = {
  PLATFORM: 40,
  ORGANIZATION: 30,
  SCHOOL: 20,
  SESSION: 10,
};

export function authenticate(req: import("express").Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token =
    header?.startsWith("Bearer ") ? header.slice(7) : (req.cookies?.accessToken as string | undefined);

  if (!token) {
    return next(new AppError("Authentication required", 401));
  }

  try {
    const payload = verifyAccessToken(token);
    const user: AuthUser = {
      id: payload.sub,
      emailId: payload.emailId,
      accessLevel: payload.accessLevel ?? "ORGANIZATION",
      organizationId: payload.organizationId,
      schoolId: payload.schoolId,
      academicYearId: payload.academicYearId ?? null,
      roleCodes: payload.roleCodes ?? [],
      permissions: payload.permissions ?? [],
      isSuperAdmin:
        (payload.roleCodes ?? []).includes("SUPER_ADMIN") ||
        payload.accessLevel === "PLATFORM",
      membershipType: null,
      memberSchoolId: payload.schoolId,
      sessionId: payload.sid,
    };
    req.user = user;
    return next();
  } catch {
    return next(new AppError("Invalid or expired token", 401));
  }
}

export function requirePermission(...codes: string[]) {
  return (req: import("express").Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError("Authentication required", 401));
    }
    if (req.user.isSuperAdmin) {
      return next();
    }
    const hasAll = codes.every((code) => req.user!.permissions.includes(code));
    if (!hasAll) {
      return next(new AppError("Insufficient permissions", 403));
    }
    return next();
  };
}

export function requireAnyPermission(...codes: string[]) {
  return (req: import("express").Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError("Authentication required", 401));
    }
    if (req.user.isSuperAdmin) {
      return next();
    }
    const hasAny = codes.some((code) => req.user!.permissions.includes(code));
    if (!hasAny) {
      return next(new AppError("Insufficient permissions", 403));
    }
    return next();
  };
}

export function requireSuperAdmin(
  req: import("express").Request,
  _res: Response,
  next: NextFunction,
) {
  if (!req.user?.isSuperAdmin) {
    return next(new AppError("Super admin only", 403));
  }
  return next();
}

/** Require user access level ranking >= target (PLATFORM > ORGANIZATION > SCHOOL > SESSION). */
export function requireAccessLevel(min: AccessLevel) {
  return (req: import("express").Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError("Authentication required", 401));
    }
    if (req.user.isSuperAdmin) return next();
    const userRank = LEVEL_RANK[req.user.accessLevel] ?? 0;
    const need = LEVEL_RANK[min];
    // SESSION is narrowest; PLATFORM users pass all. School users cannot force ORGANIZATION.
    if (min === "ORGANIZATION" && req.user.accessLevel === "SCHOOL") {
      return next(new AppError("Organization-level access required", 403));
    }
    if (min === "PLATFORM" && !req.user.isSuperAdmin) {
      return next(new AppError("Platform access required", 403));
    }
    if (userRank < need && min !== "SESSION") {
      // SCHOOL user requesting SCHOOL is ok (rank equal)
      if (!(min === "SCHOOL" && req.user.schoolId)) {
        return next(new AppError("Insufficient access level", 403));
      }
    }
    return next();
  };
}

/**
 * Router-level gate for staff-only surfaces.
 *
 * Student and parent accounts are subjects of these records, not operators of them.
 * Their read paths are the portal (`/api/portal`) and the self-service views that
 * accept a `school.*.read.own` code. Blocking them here means a tenant that
 * mistakenly grants a broad read code in the RBAC matrix still cannot expose the
 * school's registers and directories to the families in it.
 */
export function denyPortalRoles(
  req: import("express").Request,
  _res: Response,
  next: NextFunction,
) {
  if (req.user && isPortalActor(req.user)) {
    return next(
      new AppError("Student and parent accounts can only view their own records", 403),
    );
  }
  return next();
}
