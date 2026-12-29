import { describe, expect, it } from "vitest";
import en from "@/locales/en.json";
import hi from "@/locales/hi.json";
import { alertsOf, dayText, sortHomework, type Course, type Today } from "./family";

const calm: Today = {
  today: "2026-12-29", holiday: null, status: "PRESENT",
  attendance: { marked: 100, came: 90, percent: 90 },
  fees: { open: 500, overdue: 0, next: null },
  homework: { todo: 0, late: 0, next: null }, dates: [], notices: [], lastExam: null,
};

describe("family portal", () => {
  it("stays quiet when all is well, and puts an absence before money", () => {
    expect(alertsOf(calm)).toEqual([]);
    const bad = { ...calm, status: "ABSENT" as const, fees: { ...calm.fees, overdue: 100 }, homework: { ...calm.homework, late: 2 }, attendance: { marked: 40, came: 20, percent: 50 } };
    expect(alertsOf(bad).map((a) => a.key)).toEqual(["absent", "overdue", "lateHomework", "lowAttendance"]);
  });
  it("does not judge attendance on a few days", () => {
    expect(alertsOf({ ...calm, attendance: { marked: 4, came: 2, percent: 50 } })).toEqual([]);
  });
  it("lists homework to do first, by date", () => {
    const h = (id: number, state: "TODO" | "HANDED_IN" | "MARKED", dueDate: string | null) => ({ id, title: "", instructions: null, dueDate, maxMarks: 10, answer: null, state, marks: null });
    const course = { id: 1, title: "Maths", parts: [], quizzes: [], homework: [h(1, "MARKED", "2026-01-01"), h(2, "TODO", null), h(3, "TODO", "2026-02-01"), h(4, "HANDED_IN", null)] } as Course;
    expect(sortHomework([course]).map((x) => x.id)).toEqual([3, 2, 4, 1]);
  });
  it("writes dates in the chosen language", () => {
    expect(dayText("2027-03-22", "en")).toBe("22 March");
    expect(dayText("2027-03-22", "hi")).toContain("मार्च");
  });
  it("has every text in both languages", () => {
    const keys = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${at}${k}.`) : [at + k]));
    expect(keys(hi).sort()).toEqual(keys(en).sort());
  });
});
