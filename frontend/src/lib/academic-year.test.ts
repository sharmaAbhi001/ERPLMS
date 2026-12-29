import { describe, expect, it } from "vitest";
import { dayAfter, schoolYearFor, yearRequest } from "@/lib/academic-year";

describe("academic year", () => {
  it("runs from April to March", () => {
    expect(schoolYearFor(new Date(2026, 3, 1))).toEqual({ name: "2026-27", startDate: "2026-04-01", endDate: "2027-03-31" });
    expect(schoolYearFor(new Date(2027, 2, 31)).name).toBe("2026-27");
    expect(schoolYearFor(new Date(2099, 5, 1)).name).toBe("2099-00");
  });
  it("suggests the year after the last one", () => {
    expect(schoolYearFor(dayAfter("2027-03-31")).name).toBe("2027-28");
  });
  it("makes the code from the name", () => {
    expect(yearRequest(3, schoolYearFor(new Date(2026, 5, 1)), "ACTIVE")).toMatchObject({ schoolId: 3, academicYear: "2026-27", academicYearCode: "AY202627", status: "ACTIVE" });
  });
});
