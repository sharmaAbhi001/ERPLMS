import { describe, expect, it } from "vitest";
import { attendanceCard, feeCards, overviewSummary, studentsNote, topicPath, type Overview, type SchoolRow } from "@/lib/org-overview";

const row = (key: SchoolRow["status"]["key"]) => ({ status: { key, label: "" } }) as SchoolRow;
const base: Overview = {
  day: "2026-12-29",
  today: "2026-12-29",
  month: { key: "2026-12", name: "December" },
  schools: [],
  totals: { students: 900, teachers: 36, schools: 0, attendance: { day: "2026-12-29", isToday: true, pct: 91, sectionsMarked: 104, sectionsTotal: 108 }, fees: { due: 200000, collected: 96000, pct: 48, outstanding: 300000 } },
  feeMonths: [],
  attention: [],
};
const withTotals = (t: Partial<Overview["totals"]>, extra: Partial<Overview> = {}) => ({ ...base, ...extra, totals: { ...base.totals, ...t } });

describe("overview wording", () => {
  it("says what is wrong first", () => {
    expect(overviewSummary([row("ON_TRACK"), row("ON_TRACK")])).toBe("All 2 schools are on track.");
    expect(overviewSummary([row("NEEDS_ATTENTION"), row("MARKS_PENDING"), row("ON_TRACK")])).toBe("1 of 3 schools needs attention, 1 has exam marks still to enter.");
    expect(overviewSummary([row("SETUP_PENDING"), row("ON_TRACK")])).toBe("1 of 2 schools is not set up yet.");
    expect(overviewSummary([row("NEEDS_ATTENTION")])).toBe("This school needs attention.");
  });
  it("explains the attendance figure", () => {
    expect(attendanceCard(base)).toMatchObject({ value: "91%", note: "104 of 108 sections marked" });
    const earlier = attendanceCard(withTotals({ attendance: { ...base.totals.attendance!, day: "2026-12-28", isToday: false } }));
    expect(earlier.label).toMatch(/^Attendance on Mon/);
    expect(earlier.note).toContain("Today is not marked yet");
    expect(attendanceCard(withTotals({ attendance: { ...base.totals.attendance!, day: null, pct: null } })).value).toBe("Not marked");
  });
  it("says what a new school is missing", () => {
    expect(attendanceCard(withTotals({ students: 0 }))).toMatchObject({ value: "Not marked", note: "Starts once students are added" });
    expect(studentsNote(1, 0)).toBe("No teachers added yet");
    expect(studentsNote(1, 9)).toBe("With 9 teachers");
    expect(studentsNote(4, 36)).toBe("In 4 schools, with 36 teachers");
  });
  it("never shows a missing module as zero", () => {
    expect(attendanceCard(withTotals({ attendance: null })).value).toBe("Not in plan");
    expect(feeCards(withTotals({ fees: null })).map((c) => c.value)).toEqual(["Not in plan", "Not in plan"]);
  });
  it("explains the fee figures", () => {
    expect(feeCards(base)[0].note).toBe("48% of ₹2,00,000 due in December");
    expect(feeCards(withTotals({ fees: { due: 0, collected: 0, pct: null, outstanding: 0 } }))[0].note).toBe("No fees are due yet in December");
  });
  it("opens the page a problem is about", () => {
    expect(topicPath({ topic: "fees", schoolId: 4 })).toBe("/org/fees");
    expect(topicPath({ topic: "school", schoolId: 4 })).toBe("/org/schools/4");
  });
});
