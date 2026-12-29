import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schoolToday } from "../src/modules/org-reports/report-dates";
import { isLocalDb, openSchool, type TestSchool } from "./school-fixture";

describe.skipIf(!isLocalDb)("absence reports", () => {
  let s: TestSchool;
  type Kid = Awaited<ReturnType<TestSchool["child"]>>;
  let asha: Kid, ravi: Kid;
  let mother: any, stranger: any, student: any, classTeacher: any, subjectTeacher: any, office: any;
  const day = (n: number) => new Date(schoolToday().getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const report = (who: any, kid: Kid, from: number, to = from, reason = "Fever") => s.call(who, "POST", "/portal/absences", { studentId: kid.studentId, academicYearId: s.year.id, from: day(from), to: day(to), reason });
  const mine = (who: any, kid: Kid) => s.call(who, "GET", `/portal/absences?studentId=${kid.studentId}&academicYearId=${s.year.id}`);
  const list = (who: any, more = "") => s.call(who, "GET", `/attendance/absences?schoolId=${s.school.id}&academicYearId=${s.year.id}${more}`);
  const answer = (who: any, id: number, body: object) => s.call(who, "POST", `/attendance/absences/${id}/answer`, body);

  beforeAll(async () => {
    s = await openSchool();
    const c = await s.cls("Class 5", ["A", "B"]);
    const [a, b] = c.sections;
    const p = await s.parent("Meena");
    asha = await s.child("Asha", { classId: c.id, sectionId: a!.id }, { parentId: p.id });
    ravi = await s.child("Ravi", { classId: c.id, sectionId: b!.id }, { parentId: p.id });
    mother = { id: p.userId, roles: ["PARENT"] };
    stranger = { id: (await s.parent("Other")).userId, roles: ["PARENT"] };
    student = { id: asha.student.userId, roles: ["STUDENT"] };
    const assigned = ["school.attendance.read.assigned", "school.attendance.manage.assigned"];
    const teacher = async (name: string) => {
      const id = await s.user();
      const t = await s.prisma.teacher.create({ data: { userId: id, schoolId: s.school.id, firstName: name, lastName: "T", email: `${s.tag}-${name}@test.local`, designation: "Teacher", phoneNumber: "0", address: "-", city: "-", state: "-", zipCode: "-", country: "-" } as never });
      return { who: { id, roles: ["TEACHER"], permissions: assigned }, teacherId: t.id };
    };
    const one = await teacher("Class"), two = await teacher("Subject");
    classTeacher = one.who; subjectTeacher = two.who;
    const at = { schoolId: s.school.id, academicYearId: s.year.id, classId: c.id, sectionId: a!.id };
    await s.prisma.classTeacherAssignment.create({ data: { ...at, teacherId: one.teacherId } });
    await s.prisma.teacherClassAssignment.create({ data: { ...at, teacherId: two.teacherId } as never });
    office = { id: await s.user(), permissions: ["school.attendance.read", "school.attendance.manage"] };
  }, 30_000);
  afterAll(() => s?.close());

  it("only lets a parent report, and only for their own child", async () => {
    expect((await report(stranger, asha, 1)).status).toBe(403);
    expect((await report(student, asha, 1)).status).toBe(403);
    expect((await mine(stranger, asha)).status).toBe(403);
    expect((await mine(student, asha)).data).toEqual({ canReport: false, list: [] });
    expect((await mine(mother, asha)).data).toEqual({ canReport: true, list: [] });
    expect((await list(mother)).status).toBe(403);
  });

  it("refuses days that make no sense", async () => {
    expect((await report(mother, asha, 3, 2)).status).toBe(400);
    expect((await report(mother, asha, -9)).status).toBe(400);
    expect((await report(mother, asha, 1, 40)).status).toBe(400);
    expect((await report(mother, asha, 1, 1, " ")).status).toBe(400);
    expect((await report(mother, asha, 400)).status).toBe(400);
  });

  it("saves a double press once and tells the class teacher", async () => {
    const both = await Promise.all([report(mother, asha, 0, 1), report(mother, asha, 0, 1)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await s.prisma.appNotification.count({ where: { userId: classTeacher.id, type: "ABSENCE_REPORTED" } })).toBe(1);
    expect((await report(mother, ravi, 0)).status).toBe(201);
  });

  it("shows each teacher only their classes; only the class teacher or office answers", async () => {
    const names = async (who: any, more?: string) => (await list(who, more)).data.map((r: any) => [r.studentName, r.canAnswer]);
    expect(await names(classTeacher)).toEqual([["Asha Test", true]]);
    expect(await names(subjectTeacher)).toEqual([["Asha Test", false]]);
    expect((await names(office)).length).toBe(2);
    expect(await names(office, `&date=${day(1)}`)).toEqual([["Asha Test", true]]);
    const [mineToAnswer] = (await list(classTeacher)).data;
    const [raviRow] = (await list(office)).data.filter((r: any) => r.studentName.startsWith("Ravi"));
    expect((await answer(subjectTeacher, mineToAnswer.id, { allow: true })).status).toBe(403);
    expect((await answer(classTeacher, raviRow.id, { allow: true })).status).toBe(403);
    expect((await answer(office, raviRow.id, { allow: false })).status).toBe(400);
    expect((await answer(office, raviRow.id, { allow: false, answer: "Exam day" })).status).toBe(200);
    expect((await mine(mother, ravi)).data.list[0]).toMatchObject({ status: "REFUSED", answer: "Exam day" });
    // Refused days can be asked again.
    expect((await report(mother, ravi, 0)).status).toBe(201);
  });

  it("turns days already marked absent into leave, but not in a locked register", async () => {
    for (const [n, locked] of [[0, false], [1, true]] as const) {
      const at = { schoolId: s.school.id, academicYearId: s.year.id, classId: asha.classId, sectionId: asha.sectionId, attendanceDate: new Date(`${day(n)}T00:00:00Z`), status: "PUBLISHED" as const, locked };
      await s.prisma.attendanceSession.create({ data: { ...at, attendanceRows: { create: { studentEnrollmentId: asha.id, status: "ABSENT" } } } });
    }
    const [row] = (await list(classTeacher)).data;
    expect((await answer(classTeacher, row.id, { allow: true })).status).toBe(200);
    expect((await answer(classTeacher, row.id, { allow: true })).status).toBe(409);
    const marks = await s.prisma.attendanceRow.findMany({ where: { studentEnrollmentId: asha.id }, orderBy: { attendanceSession: { attendanceDate: "asc" } } });
    expect(marks.map((m) => m.status)).toEqual(["LEAVE", "ABSENT"]);
    expect(await s.prisma.appNotification.count({ where: { userId: mother.id, type: "ABSENCE_ANSWERED" } })).toBe(2);
  });

  it("lets a parent take back what is still waiting, nothing else", async () => {
    const [waiting] = (await mine(mother, ravi)).data.list;
    const [done] = (await mine(mother, asha)).data.list;
    const back = (who: any, id: number) => s.call(who, "POST", `/portal/absences/${id}/take-back`);
    expect((await back(stranger, waiting.id)).status).toBe(404);
    expect((await back(mother, done.id)).status).toBe(409);
    expect((await back(mother, waiting.id)).status).toBe(200);
    expect((await mine(mother, ravi)).data.list.map((r: any) => r.status)).toEqual(["REFUSED"]);
  });
});
