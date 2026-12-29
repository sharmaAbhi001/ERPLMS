import { classAndSection } from "./class-name";

export type Teacher = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  designation: string;
  phoneNumber?: string | null;
  subjects: Array<{ id: number; name: string }>;
  teacherSubjectAssignments: Array<{ academicYearId: number; subject: { id: number }; class: { className: string }; section: { sectionName: string } }>;
  classTeacherAssignments: Array<{ id: number; academicYearId: number; class: { className: string }; section: { sectionName: string } }>;
};
export type SubjectGroup<T> = { id: number | null; name: string; teachers: T[] };

/** Subjects from A to Z, then the teachers who have none, so they are not forgotten. */
export function bySubject<T extends Pick<Teacher, "firstName" | "lastName" | "subjects">>(teachers: T[]): SubjectGroup<T>[] {
  const groups = new Map<number, SubjectGroup<T>>();
  const sorted = [...teachers].sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
  for (const t of sorted)
    for (const s of t.subjects) {
      const g = groups.get(s.id) ?? { id: s.id, name: s.name, teachers: [] };
      g.teachers.push(t);
      groups.set(s.id, g);
    }
  const none = sorted.filter((t) => !t.subjects.length);
  return [...[...groups.values()].sort((a, b) => a.name.localeCompare(b.name)), ...(none.length ? [{ id: null, name: "No subject yet", teachers: none }] : [])];
}

/** Classes where the teacher takes this subject in the given year, such as "Class 6 A". */
export const classesOf = (t: Pick<Teacher, "teacherSubjectAssignments">, subjectId: number | null, yearId: number) =>
  t.teacherSubjectAssignments
    .filter((a) => a.academicYearId === yearId && a.subject.id === subjectId)
    .map((a) => classAndSection(a.class.className, a.section.sectionName))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
