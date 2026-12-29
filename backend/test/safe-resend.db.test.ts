import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLocalDb, openSchool, type TestSchool } from "./school-fixture";

describe.skipIf(!isLocalDb)("critical saves that are sent again", () => {
  let s: TestSchool;
  type Kid = Awaited<ReturnType<TestSchool["child"]>>;
  let kid: Kid, second: Kid;
  let cashier: any, cashier2: any, teacher: any, principal: any, mother: any;
  const key = (k = randomUUID()) => ({ "idempotency-key": k });
  const pay = (body: object, k?: Record<string, string>, who = cashier) => s.call(who, "POST", "/fees/payments", { schoolId: s.school.id, studentEnrollmentId: kid.id, amount: 300, modeOfPayment: "CASH", ...body }, k);
  const booked = () => s.prisma.feePayment.count({ where: { schoolId: s.school.id } });
  const paid = async () => Number((await s.prisma.feeDue.aggregate({ where: { studentEnrollmentId: kid.id }, _sum: { amountPaid: true } }))._sum.amountPaid);

  beforeAll(async () => {
    s = await openSchool();
    const c = await s.cls("Class 1", ["A"]);
    const at = { classId: c.id, sectionId: c.sections[0]!.id };
    const p = await s.parent("Meena");
    mother = { id: p.userId, roles: ["PARENT"] };
    kid = await s.child("Asha", at, { parentId: p.id });
    second = await s.child("Ravi", at);
    cashier = { id: await s.user(), permissions: ["school.fees.read", "school.fees.manage"] };
    cashier2 = { ...cashier, id: await s.user() };
    teacher = { id: await s.user(), permissions: ["school.attendance.manage", "school.attendance.read"] };
    principal = { ...teacher, id: await s.user() };
    await s.prisma.classFeeStructure.create({ data: { schoolId: s.school.id, academicYearId: s.year.id, classId: c.id, lines: { create: [{ feeLineType: "TUITION", amount: 1000, frequency: "MONTHLY" }] } } });
    await s.call(cashier, "POST", "/fees/assignments/backfill", { schoolId: s.school.id, academicYearId: s.year.id, classId: c.id });
  }, 30_000);
  afterAll(() => s?.close());

  it("books a payment once when it is sent again, and gives the same receipt", async () => {
    const k = key();
    const one = await pay({}, k);
    const two = await pay({}, k);
    expect([one.status, two.status]).toEqual([201, 201]);
    expect(two.data).toEqual(one.data);
    expect(two.data).toMatchObject({ appliedAmount: 300, unappliedAmount: 0, allocations: [{ amount: 300 }] });
    expect([await booked(), await paid()]).toEqual([1, 300]);
    expect(await s.prisma.appNotification.count({ where: { userId: mother.id, type: "PAYMENT_RECEIVED" } })).toBe(1);
  });

  it("books it once even when five tries arrive together", async () => {
    const [before, money] = [await booked(), await paid()];
    const k = key();
    const all = await Promise.all(Array.from({ length: 5 }, () => pay({ amount: 200 }, k)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(all.map((r) => r.data.payment.receiptNumber)).size).toBe(1);
    expect([await booked(), await paid()]).toEqual([before + 1, money + 200]);
  });

  it("keeps two real payments, and one key per person", async () => {
    const before = await booked();
    const k = key();
    await pay({ amount: 10 }, k);
    await pay({ amount: 10 }, key());
    await pay({ amount: 10 }, k, cashier2);
    expect(await booked()).toBe(before + 3);
  });

  it("refuses a used key with other details and a bad key", async () => {
    const before = await booked();
    const k = key();
    expect((await pay({ amount: 5 }, k)).status).toBe(201);
    expect((await pay({ amount: 6 }, k)).status).toBe(422);
    expect((await s.call(cashier, "POST", "/fees/payments/exam", { schoolId: s.school.id, studentEnrollmentId: kid.id, amount: 5, modeOfPayment: "CASH" }, k)).status).toBe(422);
    expect((await pay({}, key("short"))).status).toBe(400);
    expect(await booked()).toBe(before + 1);
  });

  it("does not use up the key when the save fails, and keeps the day the money was taken", async () => {
    const k = key();
    const { sectionId } = kid;
    expect((await pay({ studentEnrollmentId: 2_000_000_000 }, k)).status).toBe(404);
    const day = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const done = await pay({ amount: 7, paidAt: day }, k);
    expect(done.status).toBe(201);
    expect(done.data.payment.paidAt).toBe(day);
    // The first try had no time, a later one does: still the same payment. A clock that runs ahead is corrected.
    const twice = key();
    const first = await pay({ amount: 8 }, twice);
    expect((await pay({ amount: 8, paidAt: day }, twice)).data).toEqual(first.data);
    const ahead = await pay({ amount: 9, paidAt: new Date(Date.now() + 86_400_000).toISOString() }, key());
    expect(new Date(ahead.data.payment.paidAt).getTime()).toBeLessThanOrEqual(Date.now());
    expect(sectionId).toBeTruthy();
  });

  const register = (status: string, extra: object = {}) => ({ schoolId: s.school.id, academicYearId: s.year.id, classId: kid.classId, sectionId: kid.sectionId, attendanceDate: new Date().toISOString().slice(0, 10), rows: [{ studentEnrollmentId: kid.id, status }, { studentEnrollmentId: second.id, status: "PRESENT" }], ...extra });
  const mark = async () => (await s.prisma.attendanceRow.findFirstOrThrow({ where: { studentEnrollmentId: kid.id } })).status;
  const save = (who: any, body: object, k = key()) => s.call(who, "POST", "/attendance", body, k);

  it("saves a register once and tells the family once", async () => {
    const k = key();
    const all = await Promise.all([1, 2, 3].map(() => save(teacher, register("ABSENT", { basedOn: null }), k)));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(new Set(all.map((r) => r.data.id)).size).toBe(1);
    expect(await s.prisma.appNotification.count({ where: { userId: mother.id, type: "ABSENT" } })).toBe(1);
  });

  it("does not let an old register from a device replace what someone else saved later", async () => {
    // The teacher's own older copy may be replaced by the same teacher.
    expect((await save(teacher, register("TARDY", { basedOn: null }))).status).toBe(200);
    const seen = (await s.prisma.attendanceSession.findFirstOrThrow({ where: { classId: kid.classId } })).updatedAt.toISOString();
    expect((await save(principal, register("LEAVE", { basedOn: seen }))).status).toBe(200);
    const late = await save(teacher, register("ABSENT", { basedOn: seen }));
    expect(late.status).toBe(409);
    expect(await mark()).toBe("LEAVE");
    // Choosing "use mine" sends it without what it was based on.
    expect((await save(teacher, register("ABSENT"))).status).toBe(200);
    expect(await mark()).toBe("ABSENT");
  });
});
