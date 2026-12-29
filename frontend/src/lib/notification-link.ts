import type { Portal } from "@/lib/access";

/** Page to open for each kind of message, per portal. Missing = the message says it all. */
const PORTAL_PAGE: Record<Portal, Record<string, string>> = {
  student: { ABSENCE_ANSWERED: "attendance", ABSENT: "home", ATTENDANCE_CORRECTED: "home", PAYMENT_RECEIVED: "my-fees", FEE_REMINDER: "my-fees", RESULTS_PUBLISHED: "my-results", NOTICE: "notices" },
  parent: { ABSENCE_ANSWERED: "attendance", ABSENT: "home", ATTENDANCE_CORRECTED: "home", PAYMENT_RECEIVED: "my-fees", FEE_REMINDER: "my-fees", RESULTS_PUBLISHED: "my-results", NOTICE: "notices" },
  staff: { ABSENCE_REPORTED: "attendance/absences", LEAVE_DECIDED: "leave", NOTICE: "notices" },
};
const WORKSPACE_PAGE: Record<string, string> = { ABSENCE_REPORTED: "attendance/absences", LEAVE_REQUESTED: "ops/hr?tab=leave", LEAVE_DECIDED: "me/leave", NOTICE: "notices" };

/**
 * Where a bell message takes its reader. School admins work inside /s/:school/a/:year,
 * so their link needs an address they are already in; elsewhere there is no page to open.
 */
export function notificationLink(type: string, portal: Portal | null, pathname: string): string | null {
  if (portal) {
    const page = PORTAL_PAGE[portal][type];
    return page ? `/${portal}/${page}` : null;
  }
  const base = /^\/s\/\d+\/a\/\d+/.exec(pathname)?.[0];
  const page = WORKSPACE_PAGE[type];
  return base && page ? `${base}/${page}` : null;
}
