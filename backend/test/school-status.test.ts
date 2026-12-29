import { describe, expect, it } from "vitest";
import { pct, schoolStatus } from "../src/common/schoolStatus";
import { pickYear, reportDay, schoolToday, startOfNextMonth } from "../src/modules/org-reports/report-dates";

const healthy = { students: 200, attendancePct: 92, feesPct: 80, marksPending: 0 };
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("school status", () => {
  it("is on track when nothing is wrong", () => expect(schoolStatus(healthy).key).toBe("ON_TRACK"));
  it("needs attention below 85% attendance, not at 85%", () => {
    expect(schoolStatus({ ...healthy, attendancePct: 84 }).key).toBe("NEEDS_ATTENTION");
    expect(schoolStatus({ ...healthy, attendancePct: 85 }).key).toBe("ON_TRACK");
  });
  it("needs attention below 50% fees, not at 50%", () => {
    expect(schoolStatus({ ...healthy, feesPct: 49 }).key).toBe("NEEDS_ATTENTION");
    expect(schoolStatus({ ...healthy, feesPct: 50 }).key).toBe("ON_TRACK");
  });
  it("ignores figures that do not exist yet or are not in the plan", () =>
    expect(schoolStatus({ ...healthy, attendancePct: null, feesPct: null }).key).toBe("ON_TRACK"));
  it("puts setup first, then attention, then marks", () => {
    expect(schoolStatus({ students: 0, attendancePct: 10, feesPct: 10, marksPending: 5 }).key).toBe("SETUP_PENDING");
    expect(schoolStatus({ ...healthy, feesPct: 10, marksPending: 5 }).key).toBe("NEEDS_ATTENTION");
    expect(schoolStatus({ ...healthy, marksPending: 5 }).key).toBe("MARKS_PENDING");
  });
  it("has no percentage of nothing", () => expect(pct(0, 0)).toBeNull());
});

describe("report dates", () => {
  it("uses the date in India", () => {
    expect(schoolToday(new Date("2026-12-28T19:00:00Z"))).toEqual(day("2026-12-29"));
    expect(schoolToday(new Date("2026-12-28T18:00:00Z"))).toEqual(day("2026-12-28"));
  });
  it("stops at the end of a finished year", () => {
    expect(reportDay(day("2026-12-29"), [day("2026-03-31")])).toEqual(day("2026-03-31"));
    expect(reportDay(day("2026-12-29"), [day("2027-03-31")])).toEqual(day("2026-12-29"));
  });
  it("rolls December into January", () => expect(startOfNextMonth(day("2026-12-29"))).toEqual(day("2027-01-01")));
  it("picks the current year, a named year, or none", () => {
    const y = (id: number, name: string, isCurrent = false, status = "ACTIVE") => ({ id, schoolId: 1, academicYear: name, startDate: day(`${name}-04-01`), endDate: day(`${Number(name) + 1}-03-31`), status, isCurrent });
    const years = [y(1, "2025"), y(2, "2026"), y(3, "2027", false, "DRAFT")];
    expect(pickYear(years, day("2026-12-29"))?.id).toBe(2);
    expect(pickYear([...years, y(4, "2024", true)], day("2026-12-29"))?.id).toBe(4);
    expect(pickYear(years, day("2026-12-29"), "2025")?.id).toBe(1);
    expect(pickYear(years, day("2026-12-29"), "1999")).toBeNull();
  });
});
