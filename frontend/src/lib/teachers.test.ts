import { expect, it } from "vitest";
import { bySubject, classesOf } from "./teachers";

const t = (firstName: string, ...subjects: string[]) => ({ firstName, lastName: "", subjects: subjects.map((name) => ({ id: name.length, name })) });

it("lists a teacher under each subject and keeps the ones without a subject last", () => {
  const groups = bySubject([t("Zoya", "Maths"), t("Anil", "Maths", "Art"), t("Bela")]);
  expect(groups.map((g) => [g.name, g.teachers.map((x) => x.firstName)])).toEqual([["Art", ["Anil"]], ["Maths", ["Anil", "Zoya"]], ["No subject yet", ["Bela"]]]);
});

it("shows only this year's classes for the subject", () => {
  const at = (academicYearId: number, id: number, className: string) => ({ academicYearId, subject: { id }, class: { className }, section: { sectionName: "A" } });
  const teacherSubjectAssignments = [at(2, 7, "Class 10"), at(2, 7, "Class 6"), at(1, 7, "Class 1"), at(2, 8, "Class 2")];
  expect(classesOf({ teacherSubjectAssignments }, 7, 2)).toEqual(["Class 6 A", "Class 10 A"]);
});
