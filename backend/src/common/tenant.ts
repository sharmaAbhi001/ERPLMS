import { AppError } from "./AppError";
import type { AuthUser } from "../types/express";

export function assertOrgAccess(user: AuthUser, organizationId: number) {
  if (user.isSuperAdmin) return;
  if (user.organizationId !== organizationId) {
    throw new AppError("Access denied for this organization", 403);
  }
}

export function getUserOrgId(user: AuthUser): number {
  if (user.isSuperAdmin) {
    throw new AppError("Organization context required", 400);
  }
  if (!user.organizationId) {
    throw new AppError("User is not attached to an organization", 403);
  }
  return user.organizationId;
}

/** Org users may access any school in org; school users only their schoolId. */
export function assertSchoolScope(user: AuthUser, schoolId: number, schoolOrgId?: number) {
  if (user.isSuperAdmin) return;
  if (user.schoolId && user.schoolId !== schoolId) {
    throw new AppError("Access denied for this school", 403);
  }
  if (schoolOrgId != null && user.organizationId != null && user.organizationId !== schoolOrgId) {
    throw new AppError("Access denied for this organization", 403);
  }
  if (!user.organizationId && !user.isSuperAdmin) {
    throw new AppError("Organization context required", 403);
  }
}
