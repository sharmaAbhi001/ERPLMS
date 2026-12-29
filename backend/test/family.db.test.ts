import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schoolToday } from "../src/modules/org-reports/report-dates";
import { isLocalDb, openSchool, type TestSchool } from "./school-fixture";

describe.skipIf(!isLocalDb)("parent and student portal", () => {
  let s: TestSchool;
  type Kid = Awaited<ReturnType<TestSchool["child"]>>;
  let asha: Kid, ravi: Kid, other: Kid;
  let mother: any, student: any, stranger: any, teacher: any;
  let course: { id: number }, foreign: { id: number }, lessonId: number, homeworkId: number, quizId: number;
  const at = (who: any, path: string, kid: Kid) => s.call(who, "GET", `/portal/${path}?studentId=${kid.studentId}&academicYearId=${s.year.id}`);

  beforeAll(async () => {
    s = await openSchool();
    const c = await s.cls("Class 5", ["A", "B"]);
    const [a, b] = c.sections;
    const p = await s.parent("Meena");
    const p2 = await s.parent("Other");
    asha = await s.child("Asha", { classId: c.id, sectionId: a!.id }, { parentId: p.id });
    ravi = await s.child("Ravi", { classId: c.id, sectionId: b!.id }, { parentId: p.id });
    other = await s.child("Zoya", { classId: c.id, sectionId: a!.id }, { parentId: p2.id });
    const lms = ["school.lms.read"];
    mother = { id: p.userId, roles: ["PARENT"], permissions: lms };
    stranger = { id: p2.userId, roles: ["PARENT"], permissions: lms };
    student = { id: asha.student.userId, roles: ["STUDENT"], permissions: lms };
    teacher = { id: await s.user(), roles: ["TEACHER"], permissions: ["school.lms.read", "school.lms.manage"] };

    const today = schoolToday();
    const marks = [["PRESENT", 3], ["TARDY", 2], ["LEAVE", 1], ["ABSENT", 0]] as const;
    for (const [status, ago] of marks) {
      const session = await s.prisma.attendanceSession.create({ data: { schoolId: s.school.id, academicYearId: s.year.id, classId: c.id, sectionId: a!.id, attendanceDate: new Date(today.getTime() - ago * 86_400_000), status: "PUBLISHED" } });
      await s.prisma.attendanceRow.create({ data: { attendanceSessionId: session.id, studentEnrollmentId: asha.id, status, notes: "teacher's private note" } });
    }
    const make = (code: string) => s.prisma.lmsCourse.create({ data: { schoolId: s.school.id, academicYearId: s.year.id, title: code, code, status: "PUBLISHED" } });
    course = await make("MATHS");
    foreign = await make("OTHERCLASS");
    await s.prisma.lmsEnrollment.createMany({ data: [{ courseId: course.id, studentEnrollmentId: asha.id }, { courseId: foreign.id, studentEnrollmentId: other.id }] });
    const part = await s.prisma.lmsModule.create({ data: { courseId: course.id, title: "Part 1", lessons: { create: { title: "Lesson", content: "Hi", resourceUrl: "javascript:alert(1)" } } }, include: { lessons: true } });
    lessonId = part.lessons[0]!.id;
    homeworkId = (await s.prisma.lmsAssignment.create({ data: { courseId: course.id, title: "Sums", maxMarks: 10, dueAt: new Date(today.getTime() - 86_400_000) } })).id;
    quizId = (await s.prisma.lmsQuiz.create({ data: { courseId: course.id, title: "Quick", questions: [{ prompt: "1+1", options: ["1", "2"], correctIndex: 1 }, { prompt: "2+2", options: ["4", "5"], correctIndex: 0 }] } })).id;
  }, 30_000);
  afterAll(() => s?.close());

  it("shows a family its own child and nobody else", async () => {
    for (const path of ["day", "attendance", "learning"]) {
      const codes = [await at(mother, path, asha), await at(mother, path, ravi), await at(student, path, asha), await at(stranger, path, asha), await at(student, path, ravi), await at(teacher, path, asha)].map((r) => r.status);
      expect(codes, path).toEqual([200, 200, 200, 403, 403, 403]);
    }
  });

  it("counts attendance, warns today and keeps the teacher's note private", async () => {
    const seen = await at(mother, "attendance", asha);
    expect(seen.data).toMatchObject({ marked: 4, came: 2, absent: 1, late: 1, leave: 1, percent: 50 });
    expect(JSON.stringify(seen.data)).not.toContain("private");
    const day = (await at(mother, "day", asha)).data;
    expect(day).toMatchObject({ status: "ABSENT", homework: { todo: 1, late: 1, next: { title: "Sums" } }, fees: { open: 0, overdue: 0 } });
    expect((await at(mother, "day", ravi)).data).toMatchObject({ status: null, attendance: { marked: 0, percent: null }, homework: { todo: 0 } });
  });

  it("shows a class notice only to families in that class, newest first", async () => {
    const elsewhere = await s.cls("Class 6", ["A"]);
    const row = (title: string, ago: number, where = {}) => ({ schoolId: s.school.id, academicYearId: s.year.id, title, body: "x", createdByUserId: teacher.id, publishedAt: ago < 0 ? null : new Date(Date.now() - ago * 86_400_000), ...where });
    await s.prisma.notice.createMany({ data: [row("Everyone old", 9), row("Section B", 5, { classId: ravi.classId, sectionId: ravi.sectionId }), row("Class 6 only", 3, { classId: elsewhere.id }), row("Class 5", 2, { classId: asha.classId }), row("Everyone new", 1), row("Draft", -1)] });
    const list = async (who: any) => (await s.call(who, "GET", `/me/notices?schoolId=${s.school.id}&academicYearId=${s.year.id}`)).data.map((n: { title: string }) => n.title);
    expect(await list(student)).toEqual(["Everyone new", "Class 5", "Everyone old"]);
    expect(await list(mother)).toEqual(["Everyone new", "Class 5", "Section B", "Everyone old"]);
    expect(await list(teacher)).toContain("Class 6 only");
  });

  it("never sends quiz answers, unsafe links or another class's courses", async () => {
    const seen = await at(student, "learning", asha);
    expect(JSON.stringify(seen.data)).not.toMatch(/correctIndex|javascript:/);
    expect(seen.data.courses.map((c: { title: string }) => c.title)).toEqual(["MATHS"]);
    const list = await s.call(student, "GET", `/lms/courses?schoolId=${s.school.id}&academicYearId=${s.year.id}`);
    expect(list.data.map((c: { title: string }) => c.title)).toEqual(["MATHS"]);
  });

  it("lets only the student do the work, until it is marked", async () => {
    const work = { studentEnrollmentId: asha.id };
    const hand = (who: any, content = "2, 4", extra = {}) => s.call(who, "POST", "/lms/assignments/submit", { ...work, assignmentId: homeworkId, content, ...extra });
    expect([(await hand(mother)).status, (await hand(stranger)).status, (await hand(student, " ")).status, (await hand(student, "x", { studentEnrollmentId: other.id })).status]).toEqual([403, 403, 400, 403]);
    const sent = await hand(student);
    expect(sent.status).toBe(200);
    expect((await hand(student, "2, 5")).status).toBe(200);
    expect((await s.call(teacher, "POST", "/lms/assignments/grade", { submissionId: sent.data.id, marks: 9 })).status).toBe(200);
    expect((await hand(student, "changed")).status).toBe(409);
    expect((await at(mother, "learning", asha)).data.courses[0].homework[0]).toMatchObject({ state: "MARKED", marks: 9, answer: "2, 5" });

    const lesson = { ...work, lessonId };
    expect((await s.call(mother, "POST", "/lms/progress", lesson)).status).toBe(403);
    expect((await s.call(student, "POST", "/lms/progress", lesson)).status).toBe(200);

    const quiz = (who: any) => s.call(who, "POST", "/lms/quizzes/attempt", { ...work, quizId, answers: [1, 1] });
    expect((await quiz(mother)).status).toBe(403);
    expect((await quiz(student)).data).toMatchObject({ right: [true, false] });
    const after = (await at(student, "learning", asha)).data.courses[0];
    expect(after.quizzes[0]).toMatchObject({ tries: 1, best: 1, outOf: 2 });
    expect(after.parts[0].lessons[0].done).toBe(true);
  });
});
