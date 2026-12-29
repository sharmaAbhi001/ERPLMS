/**
 * One place that decides what a signed-in user may see inside a school session.
 *
 * Every page passes three gates, in this order:
 *   1. Plan     – the org/school subscription includes the page's module
 *                 (`/entitlements/me`). Decided by the app owner's billing.
 *   2. Audience – the page is meant for this kind of account: staff, parent or student.
 *                 Families never see staff pages, even if a tenant mis-configures RBAC.
 *   3. Permission – the user's role in this school holds the page's permission code.
 *                 Decided by the org/school in the RBAC matrix.
 *
 * The same rules drive the sidebar, the phone tab bar, the command palette and the
 * route guard, so a hidden page can't be opened by typing its URL either.
 *
 * This is a UX layer only. The API enforces the same gates (requireModule,
 * requirePermission, assertStaffActor) and scopes the rows it returns.
 */
import type { AuthUser } from "@/lib/auth";
import type { ModuleNavItem } from "@/lib/modules";

export type Audience = "staff" | "parent" | "student";

/** Which portal this account belongs to. Mirrors the API's isPortalActor rule. */
export function audienceOf(user: AuthUser | null): Audience {
  if (!user || user.isSuperAdmin) return "staff";
  if (user.roleCodes.includes("PARENT")) return "parent";
  if (user.roleCodes.includes("STUDENT")) return "student";
  return "staff";
}

/** True when the account can manage the organisation (not just one school). */
export function canReachOrg(user: AuthUser | null): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  if (user.accessLevel === "PLATFORM" || user.accessLevel === "ORGANIZATION") return true;
  return user.permissions.includes("org.schools.read");
}

/** Organization owner, admin or staff: works across schools, so gets the organization portal. */
export function managesAllSchools(user: AuthUser | null): boolean {
  return Boolean(user && !user.isSuperAdmin && user.organizationId && !user.schoolId && user.permissions.includes("org.schools.read"));
}

/** Roles that run the school from the admin workspace (/s/:id/a/:y) rather than a portal. */
const WORKSPACE_ROLES = ["ORG_OWNER", "ORG_ADMIN", "ORG_STAFF", "SCHOOL_ADMIN", "ACADEMIC_COORDINATOR", "ACCOUNTANT", "HR_MANAGER", "RECEPTIONIST"];

export type Portal = "student" | "parent" | "staff";

/**
 * Which personal portal an account lives in, or null for workspace/admin accounts.
 * Students -> /student, guardians -> /parent, teachers, librarians and other staff -> /staff.
 * Anyone who also holds an admin role keeps the full workspace instead.
 */
export function portalOf(user: AuthUser | null): Portal | null {
  if (!user || user.isSuperAdmin || !user.schoolId) return null;
  const a = audienceOf(user);
  if (a !== "staff") return a;
  const roles = user.roleCodes;
  if (roles.some((r) => WORKSPACE_ROLES.includes(r))) return null;
  if (user.membershipType === "OWNER") return null;
  if (["TEACHER", "LIBRARIAN", "STAFF"].some((r) => roles.includes(r))) return "staff";
  return null;
}

export function portalHome(portal: Portal) {
  return `/${portal}/home`;
}

/** First page an account should land on inside a session. */
export function homePathFor(user: AuthUser | null): string {
  const a = audienceOf(user);
  if (a === "parent") return "portal/parent";
  if (a === "student") return "portal/student";
  return "dashboard";
}

/** True when the user only has the `.assigned` (my classes) form of an area, not the wide one. */
export function isAssignedOnly(user: AuthUser | null, area: "students" | "attendance" | "exams" | "fees"): boolean {
  if (!user || user.isSuperAdmin) return false;
  const p = user.permissions;
  const wide = p.includes(`school.${area}.read`) || p.includes(`school.${area}.manage`);
  return !wide && (p.includes(`school.${area}.read.assigned`) || p.includes(`school.${area}.manage.assigned`));
}

/** True when choosing or managing academic years is this person's job; others open the current year. */
export function managesYears(user: AuthUser | null): boolean {
  if (!user) return false;
  return user.isSuperAdmin || ["org.schools.read", "school.academics.manage"].some((c) => user.permissions.includes(c));
}

/** True when the user may see school figures (`/dashboard/school`). Others get their own day. */
export function seesSchoolFigures(user: AuthUser | null): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return ["school.academics.read", "school.students.read.assigned", "school.fees.manage", "org.schools.read"].some((c) =>
    user.permissions.includes(c),
  );
}

export type AccessResult = "ok" | "locked" | "denied";

/**
 * Decide whether one nav item / route is open to the user.
 * `modules` is null while entitlements are still loading (treated as open so the
 * sidebar does not flash; the API still blocks).
 */
export function checkAccess(
  item: Pick<ModuleNavItem, "code" | "permission" | "audience" | "own">,
  user: AuthUser | null,
  modules: string[] | null,
): AccessResult {
  if (!user) return "denied";
  const audiences = item.audience ?? ["staff"];
  if (!user.isSuperAdmin && !audiences.includes(audienceOf(user))) return "denied";
  // My leave, my payslips: only for people who work in a school.
  if (item.own && (user.isSuperAdmin || !user.schoolId)) return "denied";
  if (item.permission && !user.isSuperAdmin) {
    const anyOf = Array.isArray(item.permission) ? item.permission : [item.permission];
    if (!anyOf.some((code) => user.permissions.includes(code))) return "denied";
  }
  if (modules && item.code !== "CORE" && !modules.includes(item.code)) return "locked";
  return "ok";
}
