import { describe, expect, it } from "vitest";
import { notificationLink } from "./notification-link";

describe("notificationLink", () => {
  it("opens the page in the reader's own portal", () => {
    expect(notificationLink("PAYMENT_RECEIVED", "parent", "/parent/home")).toBe("/parent/my-fees");
    expect(notificationLink("RESULTS_PUBLISHED", "student", "/student/home")).toBe("/student/my-results");
    expect(notificationLink("LEAVE_DECIDED", "staff", "/staff/home")).toBe("/staff/leave");
    expect(notificationLink("ABSENCE_REPORTED", "staff", "/staff/home")).toBe("/staff/attendance/absences");
    expect(notificationLink("ABSENCE_ANSWERED", "parent", "/parent/home")).toBe("/parent/attendance");
  });
  it("keeps an admin in the school and year they are working in", () => {
    expect(notificationLink("LEAVE_REQUESTED", null, "/s/4/a/9/students/12")).toBe("/s/4/a/9/ops/hr?tab=leave");
  });
  it("gives no link when there is no page for it", () => {
    expect(notificationLink("LEAVE_REQUESTED", null, "/org")).toBeNull();
    expect(notificationLink("SOMETHING_NEW", "parent", "/parent/home")).toBeNull();
  });
});
