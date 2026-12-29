import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { classRank, nextClass, nextSection, nextYearName } from "../src/modules/year-move/class-order";
import { isLocalDb, openSchool, type TestSchool } from "./school-fixture";

describe("which class comes next", () => {
  const all = ["Nursery", "LKG", "UKG", "Class 1", "Class 2", "Class 10", "Class 11 (Science)", "Class 11 (Arts)", "Class 12 (Science)", "Class 12 (Arts)"].map((className, i) => ({ id: i + 1, className }));
  const next = (name: string) => {
    const to = nextClass(all.find((c) => c.className === name)!, all);
    return typeof to === "number" ? all.find((c) => c.id === to)!.className : to;
  };
  it("follows the usual order, keeps the stream, and asks when it cannot know", () => {
    expect(["Nursery", "LKG", "UKG", "Class 1"].map(next)).toEqual(["LKG", "UKG", "Class 1", "Class 2"]);
    expect(next("Class 11 (Science)")).toBe("Class 12 (Science)");
    expect(next("Class 12 (Arts)")).toBe("leaves");
    expect(next("Class 2")).toBeNull(); // there is no Class 3
    expect(next("Class 10")).toBeNull(); // two streams to choose from
    expect([classRank("X"), classRank("Std. VII"), classRank("KG 2"), classRank("Stars")]).toEqual([10, 7, -1, null]);
  });
  it("matches sections by letter and names the next year", () => {
    expect(nextSection("1A", [{ id: 1, sectionName: "2A" }, { id: 2, sectionName: "2B" }])).toBe(1);
    expect(nextSection("C", [{ id: 1, sectionName: "A" }, { id: 2, sectionName: "B" }])).toBeNull();
    expect(nextSection("C", [{ id: 1, sectionName: "A" }])).toBe(1);
    expect(["2026-27", "2026-2027", "2099-00", "Session 2026"].map(nextYearName)).toEqual(["2027-28", "2027-2028", "2100-01", "Session 2027"]);
  });
});

describe.skipIf(!isLocalDb)("moving a school to its next year", () => {
  let s: TestSchool;
  let boss: { id: number; permissions: string[] };
  let kids: Record<"moves" | "repeats" | "leaves", Awaited<ReturnType<TestSchool["child"]>>>;
  let c1: Awaited<ReturnType<TestSchool["cls"]>>;
  let c2: typeof c1;
  const preview = async () => (await s.call(boss, "GET", `/year-move?schoolId=${s.school.id}`)).data;
  const prepare = async (extra = {}) => {
    const p = await preview();
    return s.call(boss, "POST", "/year-move/prepare", {
      schoolId: s.school.id, fromYearId: p.from.id, toYear: p.to.id ? { id: p.to.id } : { name: p.to.name, startDate: p.to.startDate, endDate: p.to.endDate },
      moves: p.rows.map((r: any) => ({ sectionId: r.sectionId, leaves: r.leaves, toClassId: r.toClassId, toSectionId: r.toSectionId })),
      stayBack: [kids.repeats.id], copyFees: true, feeIncreasePercent: 10, copyTeachers: true, ...extra,
    });
  };
  const status = async (id: number) => (await s.prisma.studentEnrollment.findUniqueOrThrow({ where: { id } })).status;

  beforeAll(async () => {
    s = await openSchool();
    boss = { id: await s.user(), permissions: ["school.students.manage", "school.academics.manage", "school.fees.manage", "school.fees.read"] };
    c1 = await s.cls("Class 1", ["1A", "1B"]);
    c2 = await s.cls("Class 2", ["2A", "2B"]);
    const at = (c: typeof c1, i = 0) => ({ classId: c.id, sectionId: c.sections.find((x) => x.sectionName.endsWith("AB"[i]!))!.id });
    kids = { moves: await s.child("Asha", at(c1), { roll: "A1" }), repeats: await s.child("Bina", at(c1, 1), { roll: "A2" }), leaves: await s.child("Chitra", at(c2), { roll: "A3" }) };
    for (const [c, amount] of [[c1, 1000], [c2, 2000]] as const)
      await s.prisma.classFeeStructure.create({ data: { schoolId: s.school.id, academicYearId: s.year.id, classId: c.id, lines: { create: { feeLineType: "TUITION", amount, frequency: "MONTHLY" } } } });
    const { feesService } = await import("../src/modules/fees/fees.service");
    await feesService.assignFeesForEnrollment(kids.moves.id);
    const rule = await s.prisma.discountRule.create({ data: { schoolId: s.school.id, name: "Merit", kind: "SCHOLARSHIP", valueType: "PERCENT", value: 50, feeTypes: ["TUITION"] } });
    await s.prisma.studentDiscount.create({ data: { discountRuleId: rule.id, studentEnrollmentId: kids.moves.id } });
  }, 30_000);
  afterAll(() => s?.close());

  it("needs both permissions, and a class for every section", async () => {
    expect((await s.call({ id: boss.id, permissions: ["school.students.manage"] }, "GET", `/year-move?schoolId=${s.school.id}`)).status).toBe(403);
    const p = await preview();
    expect(p.to).toMatchObject({ id: null, name: "2027-28", startDate: "2027-04-01", endDate: "2028-03-31" });
    expect(p.rows.map((r: any) => [r.sectionName, r.leaves, r.toClassId])).toEqual([["1A", false, c2.id], ["1B", false, c2.id], ["2A", true, null]]);
    const bad = await prepare({ moves: [{ sectionId: c1.sections[0]!.id, leaves: false, toClassId: null, toSectionId: null }] });
    expect(bad.status).toBe(400);
    expect(await s.prisma.academicYear.count({ where: { schoolId: s.school.id } })).toBe(1);
  });

  it("gives everyone a place without touching this year, and can be undone and repeated", async () => {
    const first = await prepare();
    expect(first.data).toMatchObject({ yearName: "2027-28", moved: 1, repeating: 1, leaving: 1 });
    expect(await status(kids.moves.id)).toBe("ACTIVE");
    const again = await prepare();
    expect(again.data).toMatchObject({ moved: 0, repeating: 0 });
    const undone = await s.call(boss, "POST", "/year-move/undo", { schoolId: s.school.id, yearId: first.data.yearId });
    expect(undone.data).toEqual({ removed: 2 });
    expect((await prepare()).data).toMatchObject({ moved: 1, repeating: 1 });

    const next = await s.prisma.studentEnrollment.findMany({ where: { academicYearId: first.data.yearId }, include: { section: true, feeDues: true }, orderBy: { rollNumber: "asc" } });
    expect(next.map((e) => [e.studentId, e.section.sectionName, e.rollNumber])).toEqual([[kids.moves.studentId, "2A", "A1"], [kids.repeats.studentId, "1B", "A2"]]);
    expect(next.map((e) => e.feeDues.length)).toEqual([12, 12]);
    expect(Number(next[0]!.feeDues[0]!.amountDue)).toBe(2200);
    expect(Number(next[0]!.feeDues[0]!.concessionAmount)).toBe(1100); // the discount came along
    expect(Number(next[1]!.feeDues[0]!.amountDue)).toBe(1100);
  });

  it("starts the year: moved, finished, and last year's unpaid fees still in the fee list", async () => {
    const p = await preview();
    const res = await s.call(boss, "POST", "/year-move/start", { schoolId: s.school.id, yearId: p.to.id, leavingClassIds: [c2.id] });
    expect(res.data).toEqual({ yearName: "2027-28", students: 2, finished: 1, withoutPlace: 0 });
    expect([await status(kids.moves.id), await status(kids.repeats.id), await status(kids.leaves.id)]).toEqual(["PROMOTED", "PROMOTED", "GRADUATED"]);
    const years = await s.prisma.academicYear.findMany({ where: { schoolId: s.school.id }, orderBy: { startDate: "asc" } });
    expect(years.map((y) => [y.status, y.isCurrent])).toEqual([["ARCHIVED", false], ["ACTIVE", true]]);
    const board = await s.call(boss, "GET", `/fees/payments/board?schoolId=${s.school.id}&academicYearId=${s.year.id}&classId=${c1.id}`);
    expect(board.data.students.map((x: any) => x.studentName)).toContain("Asha Test");
    const { userId } = await s.prisma.student.findUniqueOrThrow({ where: { id: kids.moves.studentId } });
    const mine = await s.call({ id: userId, roles: ["STUDENT"], permissions: ["school.fees.read.own"] }, "GET", `/fees/me?schoolId=${s.school.id}&academicYearId=${p.to.id}`);
    expect(mine.data.students).toHaveLength(1);
    expect(mine.data.earlier).toEqual([{ enrollmentId: kids.moves.id, studentName: "Asha Test", year: "2026-27", outstanding: 12_000 }]);
    expect((await s.call(boss, "POST", "/year-move/undo", { schoolId: s.school.id, yearId: p.to.id })).status).toBe(409);
  });
});
