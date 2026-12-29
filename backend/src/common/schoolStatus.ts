/**
 * The one place that decides a school's status. Every organization page uses it, so a
 * school can never be "On track" on one page and "Needs attention" on another.
 */
export const ATTENDANCE_MIN_PCT = 85;
export const FEES_MIN_PCT = 50;

export type SchoolStatusKey = "SETUP_PENDING" | "NEEDS_ATTENTION" | "MARKS_PENDING" | "ON_TRACK";

export const SCHOOL_STATUS_LABEL: Record<SchoolStatusKey, string> = {
  SETUP_PENDING: "Setup pending",
  NEEDS_ATTENTION: "Needs attention",
  MARKS_PENDING: "Marks pending",
  ON_TRACK: "On track",
};

export type SchoolStatusInput = {
  students: number;
  /** Null when attendance is not in the plan or nothing recent has been marked. */
  attendancePct: number | null;
  /** Share of this month's fees already due that is paid. Null before any due date. */
  feesPct: number | null;
  marksPending: number;
};

/** Percentages are rounded before comparing, so the status always agrees with the screen. */
export function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export const isLowAttendance = (value: number | null) => value !== null && value < ATTENDANCE_MIN_PCT;
export const isLowFees = (value: number | null) => value !== null && value < FEES_MIN_PCT;

export function schoolStatus(input: SchoolStatusInput): { key: SchoolStatusKey; label: string } {
  const key: SchoolStatusKey =
    input.students === 0
      ? "SETUP_PENDING"
      : isLowAttendance(input.attendancePct) || isLowFees(input.feesPct)
        ? "NEEDS_ATTENTION"
        : input.marksPending > 0
          ? "MARKS_PENDING"
          : "ON_TRACK";
  return { key, label: SCHOOL_STATUS_LABEL[key] };
}
