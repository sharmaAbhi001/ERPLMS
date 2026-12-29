import { describe, expect, it } from "vitest";
import { addMonths, howSoon, monthWeeks, today, whenText } from "./school-calendar";

describe("school calendar", () => {
  it("lays a month out from Monday, with every day once", () => {
    const weeks = monthWeeks("2027-02"); // starts on a Monday, 28 days
    expect(weeks).toHaveLength(4);
    expect(weeks[0]![0]).toBe("2027-02-01");
    const may = monthWeeks("2027-05"); // starts on a Saturday
    expect(may[0]).toEqual([null, null, null, null, null, "2027-05-01", "2027-05-02"]);
    expect(may.flat().filter(Boolean)).toHaveLength(31);
  });
  it("says dates in words", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(whenText({ startDate: "2027-03-22", endDate: "2027-03-22" })).toBe("Monday, 22 Mar");
    expect(whenText({ startDate: "2027-03-22", endDate: "2027-03-26" })).toBe("22 Mar to 26 Mar");
    expect(howSoon({ startDate: "2027-03-20", endDate: "2027-03-26" }, "2027-03-22")).toBe("Today");
    expect(howSoon({ startDate: "2027-03-23", endDate: "2027-03-23" }, "2027-03-22")).toBe("Tomorrow");
    expect(howSoon({ startDate: "2027-04-01", endDate: "2027-04-01" }, "2027-03-22")).toBe("In 10 days");
  });
  it("uses the day in India", () => {
    expect(today(new Date("2027-03-21T19:00:00Z"))).toBe("2027-03-22");
  });
});
