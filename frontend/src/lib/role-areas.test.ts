import { describe, expect, it } from "vitest";
import { has, roleAreas, toggle, type Permission } from "./role-areas";

const catalog = [
  "org.schools.read", "org.schools.create", "org.schools.manage", "platform.orgs.read", "school.fees.read", "school.fees.manage",
  "school.exams.read", "school.exams.manage", "school.exams.read.assigned", "school.exams.manage.assigned", "school.exams.read.own", "school.ai.use",
].map((permissionCode) => ({ permissionCode }) as Permission);

describe("role table", () => {
  it("never offers platform permissions, nor organization ones to school roles", () => {
    expect(roleAreas(catalog, false).map((a) => a.key)).toEqual(["school.exams", "school.fees", "school.ai"]);
    const all = roleAreas(catalog, true).flatMap((a) => Object.values(a.codes).flat());
    expect(all).toHaveLength(catalog.length - 1);
    expect(all).not.toContain("platform.orgs.read");
  });
  it("ticks See with Change, and clears Change with See", () => {
    const fees = roleAreas(catalog, false).find((a) => a.name === "Fees")!;
    const both = toggle(fees, "change", new Set());
    expect([...both].sort()).toEqual(["school.fees.manage", "school.fees.read"]);
    expect(toggle(fees, "see", both).size).toBe(0);
  });
  it("keeps codes from other rows, and shows a half-granted ability as not ticked", () => {
    const schools = roleAreas(catalog, true).find((a) => a.key === "org.schools")!;
    const some = new Set(["org.schools.create", "school.fees.read"]);
    expect(has(schools, "change", some)).toBe(false);
    expect(toggle(schools, "change", some).has("school.fees.read")).toBe(true);
  });
});
