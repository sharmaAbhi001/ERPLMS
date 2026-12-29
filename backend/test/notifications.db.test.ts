/** Runs against the local database filled by prisma/seed-org-test.ts; skipped without it. */
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL ?? "";
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

describe.skipIf(!local)("messages to families and staff", () => {
  let server: Server;
  let base = "";
  let prisma: typeof import("../src/infrastructure/prisma/prisma.client").prisma;
  let jwt: typeof import("../src/common/jwt");
  const tag = `notify-${Date.now()}`;
  const address = { phoneNumber: "0", address: "-", city: "-", state: "-", zipCode: "-", country: "-" };
  let ids: { org: number; school: number; year: number; cls: number; section: number; enrollment: number; student: number; exam: number; employee: number };
  const user = {} as Record<"child" | "mother" | "left" | "worker" | "hr" | "admin", number>;

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, REDIS_URL: "", RESEND_API_KEY: "" });
    ({ prisma } = await import("../src/infrastructure/prisma/prisma.client"));
    jwt = await import("../src/common/jwt");
    const { createApp } = await import("../src/app");
    server = createApp().listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

    // A new section and child inside an existing school, so its own figures stay as seeded.
    const due = await prisma.feeDue.findFirstOrThrow({
      where: { school: { organization: { slug: "four-schools" } } },
      include: { studentEnrollment: true },
      orderBy: { id: "asc" },
    });
    const { schoolId, academicYearId, classId } = due.studentEnrollment;
    const org = await prisma.organization.findUniqueOrThrow({ where: { slug: "four-schools" } });
    for (const key of ["child", "mother", "left", "worker", "hr", "admin"] as const) {
      const u = await prisma.user.create({
        data: { emailId: `${tag}-${key}@test.local`, password: "x", organizationId: org.id, schoolId, isActive: key !== "left" },
      });
      user[key] = u.id;
    }
    const hrManage = await prisma.permission.findUniqueOrThrow({ where: { permissionCode: "school.hr.manage" } });
    await prisma.role.create({
      data: {
        roleName: tag, roleCode: "HR_TEST", scopeKey: tag, schoolId, organizationId: org.id,
        rolePermissions: { create: { permissionId: hrManage.id } },
        users: { create: { userId: user.hr } },
      },
    });
    const section = await prisma.section.create({ data: { classId, sectionName: tag, sectionCode: tag } });
    const student = await prisma.student.create({
      data: {
        schoolId, userId: user.child, firstName: "Asha", lastName: "Test", dateOfBirth: new Date("2015-01-01"), gender: "FEMALE", email: `${tag}@test.local`, ...address,
        fatherName: "-", motherName: "-", guardianName: "-", guardianPhoneNumber: "-", guardianEmail: "-", guardianAddress: "-", guardianCity: "-", guardianState: "-", guardianZipCode: "-", guardianCountry: "-",
        parentStudents: {
          create: (["mother", "left"] as const).map((k) => ({
            parent: { create: { userId: user[k], schoolId, firstName: k, lastName: "Test", email: `${tag}-${k}@test.local`, ...address } },
          })),
        },
      },
    });
    const enrollment = await prisma.studentEnrollment.create({
      data: { rollNumber: tag, admissionDate: new Date(), studentId: student.id, academicYearId, classId, sectionId: section.id, schoolId },
    });
    await prisma.feeDue.create({
      data: { schoolId, studentEnrollmentId: enrollment.id, classFeeLineId: due.classFeeLineId, feeLineType: due.feeLineType, periodKey: due.periodKey, dueDate: new Date(), amountDue: 1000 },
    });
    const now = new Date();
    const exam = await prisma.exam.create({
      data: { examName: "Unit test", examCode: tag, schoolId, academicYearId, classId, examDate: now, examTime: now, examPapers: { create: { paperName: "P", paperCode: tag, paperDate: now, paperTime: now, paperDuration: 60, totalMarks: 100, passingMarks: 33, startTime: now, endTime: now } } },
      include: { examPapers: true },
    });
    await prisma.examSubmission.create({
      data: { schoolId, studentEnrollmentId: enrollment.id, examId: exam.id, examPaperId: exam.examPapers[0]!.id, examResult: { create: { schoolId, obtainedMarks: 70, totalMarks: 100, percentage: 70 } } },
    });
    const employee = await prisma.hrEmployee.create({ data: { schoolId, userId: user.worker, firstName: "Ravi", lastName: "Test", designation: "Clerk" } });
    ids = { org: org.id, school: schoolId, year: academicYearId, cls: classId, section: section.id, enrollment: enrollment.id, student: student.id, exam: exam.id, employee: employee.id };
  }, 30_000);

  afterAll(async () => {
    const people = Object.values(user);
    if (ids) {
      await prisma.hrEmployee.deleteMany({ where: { id: ids.employee } });
      await prisma.exam.deleteMany({ where: { id: ids.exam } });
      await prisma.student.deleteMany({ where: { id: ids.student } });
      await prisma.section.deleteMany({ where: { id: ids.section } });
    }
    await prisma?.role.deleteMany({ where: { scopeKey: tag } });
    await prisma?.auditLog.deleteMany({ where: { userId: { in: people } } });
    await prisma?.domainEvent.deleteMany({ where: { actorId: { in: people } } });
    await prisma?.user.deleteMany({ where: { emailId: { startsWith: tag } } });
    server?.close();
    await prisma?.$disconnect();
  });

  const call = async (who: keyof typeof user, method: string, path: string, body?: unknown, cookie?: string) => {
    const token = jwt.signAccessToken({
      sub: user[who], emailId: "t@t.test", accessLevel: "SCHOOL", organizationId: ids.org, schoolId: ids.school, academicYearId: ids.year, roleCodes: ["SCHOOL_ADMIN"],
      permissions: who === "admin" || who === "hr" ? ["school.attendance.manage", "school.exams.manage", "school.fees.read", "school.fees.manage", "school.hr.manage"] : [],
    });
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: ((await res.json()) as { data: any }).data };
  };
  const inbox = async (who: keyof typeof user, type: string) => prisma.appNotification.findMany({ where: { userId: user[who], type }, orderBy: { id: "asc" } });
  const register = (status: string, daysAgo = 0) =>
    call("admin", "POST", "/attendance", {
      schoolId: ids.school, academicYearId: ids.year, classId: ids.cls, sectionId: ids.section,
      attendanceDate: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
      rows: [{ studentEnrollmentId: ids.enrollment, status }],
    });

  it("tells the child and parent about an absence once, then about a correction", async () => {
    expect((await register("ABSENT")).status).toBe(200);
    await register("ABSENT");
    expect(await inbox("child", "ABSENT")).toHaveLength(1);
    const [note] = await inbox("mother", "ABSENT");
    expect(note!.title).toMatch(/^Asha was absent on /);
    expect(await inbox("left", "ABSENT")).toHaveLength(0);
    await register("PRESENT");
    expect(await inbox("mother", "ATTENDANCE_CORRECTED")).toHaveLength(1);
  });

  it("stays quiet when an old register is filled in late", async () => {
    await register("ABSENT", 30);
    expect(await inbox("mother", "ABSENT")).toHaveLength(1);
  });

  it("reports a payment to the family and records who took it", async () => {
    const paid = await call("admin", "POST", "/fees/payments", { schoolId: ids.school, studentEnrollmentId: ids.enrollment, amount: 400 });
    expect(paid.status).toBe(201);
    const [note] = await inbox("mother", "PAYMENT_RECEIVED");
    expect(note!.title).toBe("₹400 fee payment received for Asha");
    expect(note!.body).toContain(paid.data.payment.receiptNumber);

    const refund = await call("admin", "POST", "/fees/refunds", { schoolId: ids.school, studentEnrollmentId: ids.enrollment, feePaymentId: paid.data.payment.id, amount: 100, reason: "Paid twice" });
    const concession = await call("admin", "POST", "/fees/concessions", { schoolId: ids.school, studentEnrollmentId: ids.enrollment, amount: 50, reason: "Sibling" });
    expect([refund.status, concession.status]).toEqual([201, 201]);
    const log = await prisma.auditLog.findMany({ where: { userId: user.admin, action: { startsWith: "FEE_" } }, orderBy: { id: "asc" } });
    expect(log.map((l) => [l.action, (l.metadata as any).amount, l.organizationId])).toEqual([
      ["FEE_PAYMENT_RECORDED", 400, ids.org],
      ["FEE_REFUND_RECORDED", 100, ids.org],
      ["FEE_CONCESSION_GIVEN", 50, ids.org],
    ]);
  });

  it("reminds a late family once a week, and never one that owes nothing", async () => {
    const mine = async () => ((await call("admin", "GET", `/fees/reports/overdue?schoolId=${ids.school}&academicYearId=${ids.year}`)).data as any[]).find((f) => f.enrollmentId === ids.enrollment);
    const remind = () => call("admin", "POST", "/fees/reminders", { schoolId: ids.school, academicYearId: ids.year, enrollmentIds: [ids.enrollment] });
    const dues = { studentEnrollmentId: ids.enrollment };
    await prisma.feeDue.updateMany({ where: dues, data: { dueDate: new Date(Date.now() + 86_400_000) } });
    expect(await mine()).toBeUndefined(); // owed, but not late yet
    expect((await remind()).status).toBe(409);

    const due = await prisma.feeDue.findFirstOrThrow({ where: { ...dues, status: { in: ["PENDING", "PARTIALLY_PAID"] } } });
    await prisma.feeDue.update({ where: { id: due.id }, data: { dueDate: new Date("2026-06-10") } });
    const owed = Number(due.amountDue) - Number(due.amountPaid) - Number(due.concessionAmount);
    expect(await mine()).toMatchObject({ amount: owed, canRemind: true, remindedAt: null });
    expect((await call("worker", "POST", "/fees/reminders", { schoolId: ids.school, academicYearId: ids.year })).status).toBe(403);
    expect((await remind()).data).toEqual({ reminded: 1 });
    expect((await remind()).status).toBe(409);
    const notes = await inbox("mother", "FEE_REMINDER");
    expect(notes.map((x) => x.title)).toEqual([`₹${owed.toLocaleString("en-IN")} of Asha's fees is overdue`]);
    expect((await mine()).canRemind).toBe(false);
  });

  it("shows an owner the activity of their own organization only", async () => {
    const other = await prisma.organization.findFirstOrThrow({ where: { id: { not: ids.org } } });
    const as = (organizationId: number, permissions: string[]) =>
      jwt.signAccessToken({ sub: user.admin, emailId: "t@t.test", accessLevel: "ORGANIZATION", organizationId, schoolId: null, academicYearId: null, roleCodes: ["ORG_OWNER"], permissions });
    const read = async (token: string, query = "") => {
      const res = await fetch(`${base}/org-reports/activity?topic=money${query}`, { headers: { authorization: `Bearer ${token}` } });
      return { status: res.status, data: ((await res.json()) as { data: any }).data };
    };
    const both = ["org.schools.read", "org.staff.read"];
    const seen = await read(as(ids.org, both), `&schoolId=${ids.school}`);
    expect(seen.data.items.find((r: any) => r.action === "FEE_REFUND_RECORDED")).toMatchObject({ amount: 100, reason: "Paid twice", student: "Asha Test" });
    expect(seen.data.items.every((r: any) => /^(FEE|BILLING)_/.test(r.action))).toBe(true);
    const foreign = await read(as(other.id, both));
    expect(foreign.data.items.some((r: any) => r.student === "Asha Test")).toBe(false);
    expect((await read(as(ids.org, ["org.schools.read"]))).status).toBe(403);
  });

  it("announces results once, even if they are published again", async () => {
    expect((await call("admin", "POST", "/exams/publish", { examId: ids.exam })).status).toBe(200);
    await call("admin", "POST", "/exams/publish", { examId: ids.exam });
    expect(await inbox("mother", "RESULTS_PUBLISHED")).toHaveLength(1);
    expect(await inbox("child", "RESULTS_PUBLISHED")).toHaveLength(1);
  });

  it("sends a leave request to HR and the decision back to the person", async () => {
    const asked = await call("worker", "POST", "/me/leave", { startDate: "2027-01-05", endDate: "2027-01-06" });
    expect(asked.status).toBe(201);
    const [request] = await inbox("hr", "LEAVE_REQUESTED");
    expect(request!.title).toBe("Ravi Test asked for leave");
    expect(await inbox("worker", "LEAVE_REQUESTED")).toHaveLength(0);
    await call("hr", "PATCH", `/ops/hr/leave/${asked.data.id}`, { status: "APPROVED" });
    const [decision] = await inbox("worker", "LEAVE_DECIDED");
    expect(decision).toMatchObject({ title: "Your leave is approved", body: "5 Jan 2027 to 6 Jan 2027." });
  });

  it("marks this device and signs out only the person's other devices", async () => {
    const session = (userId: number) => prisma.session.create({ data: { userId, familyId: `${tag}-${Math.random()}`, refreshTokenHash: "x", expiresAt: new Date(Date.now() + 60_000) } });
    const here = await session(user.mother);
    await session(user.mother);
    const someoneElse = await session(user.child);
    const cookie = `refreshToken=${jwt.signRefreshToken({ sub: user.mother, sid: here.id })}`;
    const list = await call("mother", "GET", "/auth/sessions", undefined, cookie);
    expect(list.data).toHaveLength(2);
    expect(list.data.filter((s: any) => s.current).map((s: any) => s.id)).toEqual([here.id]);
    expect((await call("mother", "DELETE", `/auth/sessions/${someoneElse.id}`, undefined, cookie)).status).toBe(404);
    // Without knowing which device is asking, nothing is signed out.
    expect((await call("mother", "DELETE", "/auth/sessions")).status).toBe(401);
    expect((await call("mother", "DELETE", "/auth/sessions", undefined, cookie)).data).toEqual({ signedOut: 1 });
    const open = await prisma.session.findMany({ where: { userId: { in: [user.mother, user.child] }, isRevoked: false }, orderBy: { id: "asc" } });
    expect(open.map((s) => s.id)).toEqual([here.id, someoneElse.id]);
  });
});
