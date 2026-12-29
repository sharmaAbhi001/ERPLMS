import { expect, it } from "vitest";
import { classAndSection } from "./class-name";

it("does not say the class twice", () => {
  expect([["Nursery", "Nursery A"], ["Class 1", "1A"], ["Class 1", "A"], ["Class 1", "12A"], ["Class 11 (Science)", "11A"], ["Class 1", ""]].map(([c, s]) => classAndSection(c!, s))).toEqual([
    "Nursery A", "Class 1A", "Class 1 A", "Class 1 12A", "Class 11A (Science)", "Class 1",
  ]);
});
