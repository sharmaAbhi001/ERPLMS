export { AppError } from "./AppError";
export { asyncHandler } from "./asyncHandler";
export { sendSuccess, sendNotImplemented } from "./response";
export { errorHandler, notFoundHandler } from "./errorHandler";
export {
  authenticate,
  requirePermission,
  requireAnyPermission,
  requireSuperAdmin,
  requireAccessLevel,
  denyPortalRoles,
} from "./middleware";
export { hashPassword, verifyPassword } from "./password";
export {
  signAccessToken,
  verifyAccessToken,
  decodeAccessTokenIgnoreExp,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  tokensEqual,
  parseDurationToMs,
} from "./jwt";
export { writeAuditLog } from "./audit";
export { emitDomainEvent } from "./events";
export { notifyFamilies, notifyUsers, usersWithPermission, inr, plainDay } from "./notify";
export {
  loginRateLimit,
  forgotPasswordRateLimit,
  otpVerifyRateLimit,
  rateLimit,
} from "./rateLimit";
export { sessionRateLimit } from "./token-bucket";
export { SafeResend, saveOnce } from "./idempotency";
export { requireModule, resolveEnabledModules, seedModuleCatalog, activateOrgPlan } from "./entitlements";
export { assertOrgAccess, getUserOrgId, assertSchoolScope } from "./tenant";
export {
  assertSchoolAccess,
  assertEnrollmentInSchool,
  assertEnrollmentReadable,
  assertEnrollmentActor,
  assertStudentReadable,
  assertStaffActor,
  resolveOwnStudentIds,
  isPortalActor,
  PORTAL_ROLE_CODES,
  parseId,
} from "./schoolAccess";
export {
  seedOrganizationRoles,
  seedSchoolRoles,
  findAssignableRole,
  resolveAccessLevel,
  systemScopeKey,
  orgScopeKey,
  schoolScopeKey,
  canAssignSchoolAdmin,
  ASSIGNABLE_ORG_STAFF_ROLE_CODES,
  ASSIGNABLE_SCHOOL_STAFF_ROLE_CODES,
  PRIVILEGED_ROLE_CODES,
} from "./rbac";
