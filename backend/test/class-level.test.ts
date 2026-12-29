import { describe, expect, it } from "vitest";
import { classLevel } from "../src/modules/org-reports/class-level";

describe("class level from the class name", () => {
  it.each([
    ["LKG", "Pre-primary"], ["Pre-Primary A", "Pre-primary"], ["Nursery", "Pre-primary"],
    ["Class 1", "Primary (1 to 5)"], ["5th", "Primary (1 to 5)"], ["Class IV", "Primary (1 to 5)"],
    ["Grade 8", "Middle (6 to 8)"], ["VII", "Middle (6 to 8)"],
    ["Class X", "Secondary (9 and 10)"], ["9", "Secondary (9 and 10)"],
    ["XI Science", "Senior secondary (11 and 12)"], ["Class 12 Commerce", "Senior secondary (11 and 12)"],
    ["Music batch", "Other classes"], ["Class 15", "Other classes"],
  ])("%s is %s", (name, level) => expect(classLevel(name)).toBe(level));
});
