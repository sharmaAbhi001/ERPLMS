import { formatINR } from "@/lib/format";

export type ActivityRow = {
  id: number;
  action: string;
  at: string;
  by: string | null;
  organization: string | null;
  school: string | null;
  student: string | null;
  amount: number | null;
  reason: string | null;
};

const SENTENCE: Record<string, string> = {
  FEE_PAYMENT_RECORDED: "Took a fee payment",
  FEE_REFUND_RECORDED: "Gave a refund",
  FEE_CONCESSION_GIVEN: "Gave a concession",
  FEE_INVOICE_MARKED_PAID: "Marked a fee invoice as paid",
  BILLING_INVOICE_ISSUED: "Sent a plan invoice",
  BILLING_INVOICE_PAID: "Plan invoice was paid",
  BILLING_INVOICE_VOID: "Cancelled a plan invoice",
  BILLING_INVOICE_COMPLIMENTARY: "Gave a plan for free",
  ORG_OWNER_CREATED: "Added an organization owner",
  ORG_STAFF_CREATED: "Added a person",
  ORG_STAFF_ROLE_ASSIGNED: "Changed a person's role",
  ORG_USER_DEACTIVATED: "Turned off a person's sign-in",
  ORG_USER_REACTIVATED: "Turned on a person's sign-in",
  ORG_ROLE_PERMISSIONS_UPDATED: "Changed what a role can do",
  SCHOOL_ROLE_PERMISSIONS_UPDATED: "Changed what a school role can do",
  ORG_SUSPENDED: "Paused an organization",
  ORG_ACTIVATED: "Reopened an organization",
  SCHOOL_CREATED: "Added a school",
  SCHOOL_UPDATED: "Changed a school's details",
  ACADEMIC_SESSION_CREATED: "Added an academic year",
  ACADEMIC_SESSION_STATUS: "Changed an academic year's status",
  LEAVE_APPROVED: "Approved leave",
  LEAVE_REJECTED: "Rejected leave",
  AUTH_PASSWORD_RESET_REQUESTED: "Asked for a password reset code",
  AUTH_PASSWORD_RESET_COMPLETED: "Set a new password",
  AUTH_OTHER_SESSIONS_ENDED: "Signed out their other devices",
  AUTH_REFRESH_REUSE: "An old sign-in was used again, so it was ended for safety",
};

/** What happened, in words. An action added later still reads as words, not as a code. */
export function activityTitle(row: Pick<ActivityRow, "action" | "student" | "amount">): string {
  const words = row.action.replace(/_/g, " ").toLowerCase();
  const what = SENTENCE[row.action] ?? words.charAt(0).toUpperCase() + words.slice(1);
  const amount = row.amount === null ? "" : ` of ${formatINR(row.amount)}`;
  const student = row.student ? ` for ${row.student}` : "";
  return `${what}${amount}${student}`;
}
