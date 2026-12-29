import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLocalDb, openSchool, type TestSchool } from "./school-fixture";

describe.skipIf(!isLocalDb)("calendar, documents and teachers by subject", () => {
  let s: TestSchool;
  const folder = mkdtempSync(path.join(tmpdir(), "erplms-docs-"));
  let head: { id: number; permissions: string[] };
  let mother: { id: number; roles: string[] };
  let stranger: typeof mother;
  let guard: { id: number; permissions: string[]; roles: string[] };
  let kid: Awaited<ReturnType<TestSchool["child"]>>;
  beforeAll(async () => {
    s = await openSchool({ UPLOAD_DIR: folder });
    head = { id: await s.user(), permissions: ["school.students.read", "school.students.manage", "school.academics.manage", "school.teachers.read", "school.teachers.manage"] };
    guard = { id: await s.user(), permissions: ["school.visitors.manage"], roles: ["SECURITY"] };
    const p = await s.parent("Meena");
    mother = { id: p.userId, roles: ["PARENT"] };
    stranger = { id: (await s.parent("Other")).userId, roles: ["PARENT"] };
    const c = await s.cls("Class 1", ["A"]);
    kid = await s.child("Asha", { classId: c.id, sectionId: c.sections[0]!.id }, { parentId: p.id });
  }, 30_000);
  afterAll(async () => {
    await s?.close();
    rmSync(folder, { recursive: true, force: true });
  });

  it("lets everyone read the calendar and only managers change it", async () => {
    const event = { schoolId: s.school.id, academicYearId: s.year.id, title: "Holi", type: "HOLIDAY", startDate: "2027-03-22", endDate: "2027-03-22" };
    expect((await s.call(mother, "POST", "/calendar", event)).status).toBe(403);
    expect((await s.call(head, "POST", "/calendar", { ...event, endDate: "2027-03-20" })).status).toBe(400);
    expect((await s.call(head, "POST", "/calendar", { ...event, startDate: "2029-01-01", endDate: "2029-01-01" })).status).toBe(400);
    const made = await s.call(head, "POST", "/calendar", event);
    expect(made.status).toBe(201);
    const seen = await s.call(mother, "GET", `/calendar?schoolId=${s.school.id}&academicYearId=${s.year.id}`);
    expect(seen.data).toEqual([{ id: String(made.data.id), title: "Holi", type: "HOLIDAY", startDate: "2027-03-22", endDate: "2027-03-22", note: null, fixed: false }]);
    expect((await s.call(head, "DELETE", `/calendar/${made.data.id}`)).status).toBe(200);
  });

  it("keeps a child's papers to the office and the family", async () => {
    const add = (who: any, bytes: string, title = "Birth certificate") => {
      const form = new FormData();
      form.set("studentId", String(kid.studentId));
      form.set("title", title);
      form.set("docType", "BIRTH_CERTIFICATE");
      form.set("file", new Blob([bytes], { type: "application/pdf" }), "../../evil.pdf");
      return s.call(who, "POST", "/documents", form);
    };
    expect((await add(mother, "%PDF-1.4 hi")).status).toBe(403);
    expect((await add(head, "<html>not a pdf")).status).toBe(400);
    const doc = await add(head, "%PDF-1.4 hi");
    expect(doc.status).toBe(201);
    const list = (who: any) => s.call(who, "GET", `/documents?studentId=${kid.studentId}`);
    expect((await list(mother)).data).toHaveLength(1);
    expect([(await list(stranger)).status, (await list(guard)).status]).toEqual([403, 403]);
    const file = await fetch(`${s.base}/documents/${doc.data.id}/file`, { headers: { authorization: `Bearer ${s.token(mother)}` } });
    expect(await file.text()).toBe("%PDF-1.4 hi");
    expect((await s.call(stranger, "GET", `/documents/${doc.data.id}/file`)).status).toBe(403);
    expect((await s.call(head, "DELETE", `/documents/${doc.data.id}`)).status).toBe(200);
    expect(readdirSync(path.join(folder, "documents", String(s.school.id)))).toHaveLength(0);
  });

  it("files a teacher under the subjects they teach in the school", async () => {
    const subject = async (n: string) => (await s.prisma.subject.create({ data: { subjectName: n, subjectCode: n, schoolId: s.school.id } })).id;
    const [maths, art] = [await subject("Maths"), await subject("Art")];
    const teacher = await s.prisma.teacher.create({ data: { userId: await s.user(), schoolId: s.school.id, firstName: "Ravi", lastName: "T", email: `${s.tag}-t@test.local`, designation: "Teacher", phoneNumber: "0", address: "-", city: "-", state: "-", zipCode: "-", country: "-" } });
    expect((await s.call(head, "PUT", `/teachers/${teacher.id}/subjects`, { subjectIds: [maths] })).status).toBe(200);
    expect((await s.call(head, "PUT", `/teachers/${teacher.id}/subjects`, { subjectIds: [999_999_99] })).status).toBe(400);
    await s.call(head, "POST", "/teachers/assignments", { schoolId: s.school.id, teacherId: teacher.id, subjectId: art, classId: kid.classId, sectionId: kid.sectionId, academicYearId: s.year.id });
    const list = await s.call(head, "GET", `/teachers?schoolId=${s.school.id}`);
    expect(list.data[0].subjects.map((x: any) => x.name).sort()).toEqual(["Art", "Maths"]);
  });
});
