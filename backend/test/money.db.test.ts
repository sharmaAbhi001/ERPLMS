import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLocalDb, openSchool, type TestSchool } from "./school-fixture";

const KEY = "rzp_test_abc123";
const SECRET = "secret-of-the-school";
const HOOK = "webhook-secret";
const sign = (text: string, secret: string) => createHmac("sha256", secret).update(text).digest("hex");

describe.skipIf(!isLocalDb)("late fees, discounts and online payment", () => {
  let s: TestSchool;
  let razorpay: Server;
  /** What the fake Razorpay knows about. */
  const payments = new Map<string, { id: string; order_id: string; amount: number; currency: string; status: string }>();
  let orders = 0;
  let cancelled: string[] = [];
  let boss: { id: number; permissions: string[] };
  let owner: { id: number; permissions: string[]; level: string; roles: string[] };
  let mother: { id: number; permissions: string[]; roles: string[] };
  let stranger: typeof mother;
  let elder: Awaited<ReturnType<TestSchool["child"]>>;
  let younger: Awaited<ReturnType<TestSchool["child"]>>;
  const dues = (id: number) => s.prisma.feeDue.findMany({ where: { studentEnrollmentId: id }, orderBy: [{ dueDate: "asc" }, { id: "asc" }], include: { lateFee: true } });

  beforeAll(async () => {
    razorpay = createServer((req, res) => {
      let text = "";
      req.on("data", (c) => (text += c)).on("end", () => {
        const send = (code: number, body: unknown) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
        if (req.headers.authorization !== `Basic ${Buffer.from(`${KEY}:${SECRET}`).toString("base64")}`) return send(401, {});
        const pay = req.url!.match(/^\/payments\/(\w+)(\/capture)?$/);
        if (req.url === "/orders") return send(200, { id: `order_${s.tag}_${++orders}` });
        if (req.url === "/payment_links") return send(200, { id: `plink_${s.tag}_${++orders}`, short_url: "https://rzp.test/x" });
        if (req.url!.endsWith("/cancel")) return cancelled.push(req.url!), send(200, {});
        if (pay) {
          const p = payments.get(pay[1]!);
          if (!p) return send(400, { error: { description: "no such payment" } });
          if (pay[2]) p.status = "captured";
          return send(200, p);
        }
        send(200, { items: [] });
      });
    }).listen(0);
    s = await openSchool({
      RAZORPAY_API_URL: `http://127.0.0.1:${(razorpay.address() as AddressInfo).port}`, PAYMENT_KEYS_SECRET: "x".repeat(40),
      BILLING_PROVIDER: "razorpay", RAZORPAY_KEY_ID: KEY, RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: HOOK,
    });
    boss = { id: await s.user(), permissions: ["school.fees.read", "school.fees.manage"] };
    owner = { id: await s.user(), permissions: ["org.schools.manage", "org.schools.read"], level: "ORGANIZATION", roles: ["ORG_OWNER"] };
    const c = await s.cls("Class 1", ["A"]);
    const at = { classId: c.id, sectionId: c.sections[0]!.id };
    const p = await s.parent("Meena");
    mother = { id: p.userId, permissions: ["school.fees.read.own"], roles: ["PARENT"] };
    stranger = { id: (await s.parent("Other")).userId, permissions: ["school.fees.read.own"], roles: ["PARENT"] };
    elder = await s.child("Elder", at, { parentId: p.id, born: "2014-01-01" });
    younger = await s.child("Younger", at, { parentId: p.id, born: "2017-01-01" });
    await s.prisma.classFeeStructure.create({
      data: { schoolId: s.school.id, academicYearId: s.year.id, classId: c.id, lines: { create: [
        { feeLineType: "TUITION", amount: 1000, frequency: "MONTHLY" }, { feeLineType: "EXAM", amount: 500, frequency: "ANNUAL" },
      ] } },
    });
    await s.call(boss, "POST", "/fees/assignments/backfill", { schoolId: s.school.id, academicYearId: s.year.id, classId: c.id });
  }, 30_000);
  afterAll(async () => {
    await s?.close();
    razorpay?.close();
  });

  it("adds a daily late fee once per day, up to the limit, and never to paid or waived months", async () => {
    const { applyLateFees } = await import("../src/modules/fees/late-fees");
    const rule = { schoolId: s.school.id, enabled: true, kind: "PER_DAY", amount: 10, graceDays: 5, maxAmount: 200, startsOn: "2026-05-01" };
    expect((await s.call(mother, "PUT", "/fees/late-fee", rule)).status).toBe(403);
    expect((await s.call(boss, "PUT", "/fees/late-fee", { ...rule, maxAmount: null })).status).toBe(400);
    await s.prisma.lateFeeRule.create({ data: { ...rule, kind: "PER_DAY", startsOn: new Date(rule.startsOn) } });
    await s.prisma.feeDue.updateMany({ where: { studentEnrollmentId: elder.id, periodKey: "2026-06" }, data: { amountPaid: 1000, status: "PAID" } });
    const on = (d: string) => applyLateFees(s.school.id, new Date(`${d}T00:00:00.000Z`));
    const may = async () => (await dues(elder.id)).find((d) => d.periodKey === "2026-05")!;
    await on("2026-05-06");
    expect(Number((await may()).amountDue)).toBe(1000); // still inside the 5 days
    await on("2026-05-08");
    await Promise.all([on("2026-05-08"), on("2026-05-08")]);
    expect(Number((await may()).amountDue)).toBe(1020);
    await on("2026-06-20");
    const rows = await dues(elder.id);
    expect(rows.filter((d) => d.periodKey !== "EXAM").slice(0, 4).map((d) => [d.periodKey, Number(d.amountDue)])).toEqual([
      ["2026-04", 1000], ["2026-05", 1200], ["2026-06", 1000], ["2026-07", 1000],
    ]);
    const gone = await s.call(boss, "POST", "/fees/late-fee/remove", { schoolId: s.school.id, studentEnrollmentId: elder.id, reason: "Was ill" });
    expect(gone.data).toEqual({ removed: 200 });
    await on("2026-06-25");
    expect(Number((await may()).amountDue)).toBe(1000);
    await s.prisma.lateFeeRule.update({ where: { schoolId: s.school.id }, data: { enabled: false } });
  });

  it("finds the younger child, takes the discount off tuition only, and returns it for coming months", async () => {
    const at = `schoolId=${s.school.id}&academicYearId=${s.year.id}`;
    const siblings = await s.call(boss, "GET", `/fees/discounts/siblings?${at}`);
    expect(siblings.data.map((x: any) => x.name)).toEqual(["Younger Test"]);
    const rule = (await s.call(boss, "POST", "/fees/discounts", { schoolId: s.school.id, name: "Sibling", kind: "SIBLING", valueType: "PERCENT", value: 10, feeTypes: ["TUITION"] })).data;
    // Younger's May carries a 200 late fee; it is not discounted.
    const given = await s.call(boss, "POST", `/fees/discounts/${rule.id}/students`, { enrollmentIds: [younger.id] });
    expect(given.data).toEqual({ given: 1, saved: 1200 });
    expect((await s.call(boss, "POST", `/fees/discounts/${rule.id}/students`, { enrollmentIds: [younger.id] })).status).toBe(409);
    const mine = (await s.call(mother, "GET", `/fees/me?${at}`)).data.students.find((x: any) => x.enrollmentId === younger.id);
    const late = (await dues(younger.id)).reduce((t, d) => t + Number(d.lateFee?.amount ?? 0), 0);
    expect(mine.totals.outstanding).toBe(12_000 + 500 + late - 1200);
    expect(mine.lateFee).toBe(late);
    const [row] = (await s.call(boss, "GET", `/fees/discounts?${at}`)).data;
    expect(row.students[0]).toMatchObject({ name: "Younger Test", saved: 1200 });
    expect((await s.call(boss, "DELETE", `/fees/discounts/${rule.id}`)).status).toBe(409);
    const { schoolToday } = await import("../src/modules/org-reports/report-dates");
    const coming = (await dues(younger.id)).filter((d) => d.feeLineType === "TUITION" && d.dueDate >= schoolToday()).length;
    expect((await s.call(boss, "DELETE", `/fees/student-discounts/${row.students[0].id}`)).data).toEqual({ addedBack: coming * 100 });
  });

  const account = { enabled: true, keyId: KEY, keySecret: SECRET, webhookSecret: HOOK };
  it("lets only the owner connect Razorpay, checks the key and never gives the secret back", async () => {
    const put = (who: any, extra = {}) => s.call(who, "PUT", "/fees/online/account", { schoolId: s.school.id, ...account, ...extra });
    expect((await put(boss)).status).toBe(403);
    expect((await put(owner, { keySecret: "wrong-secret" })).status).toBe(400);
    const saved = await put(owner);
    expect(saved.data).toMatchObject({ enabled: true, keyId: KEY, testMode: true, hasWebhookSecret: true });
    expect(JSON.stringify(saved.data)).not.toContain(SECRET);
    const row = await s.prisma.schoolPaymentAccount.findUniqueOrThrow({ where: { schoolId: s.school.id } });
    expect(row.keySecretEnc).not.toContain(SECRET);
  });

  const start = (who: any, amount: number, examOnly = false) => s.call(who, "POST", "/fees/online/order", { schoolId: s.school.id, studentEnrollmentId: elder.id, amount, examOnly });
  const confirm = (orderId: string, paymentId: string, signature = sign(`${orderId}|${paymentId}`, SECRET)) =>
    s.call(mother, "POST", "/fees/online/confirm", { schoolId: s.school.id, orderId, paymentId, signature });
  const hook = (path: string, body: unknown, secret = HOOK) => {
    const text = JSON.stringify(body);
    return fetch(`${s.base}/payments/razorpay/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sign(text, secret) }, body: text });
  };
  const receipts = () => s.prisma.feePayment.findMany({ where: { studentEnrollmentId: elder.id }, orderBy: { id: "asc" } });

  it("books an online payment once when the browser and Razorpay report it together", async () => {
    expect((await start(stranger, 100)).status).toBe(403);
    expect((await start(boss, 100)).status).toBe(403);
    expect((await start(mother, 99_999)).status).toBe(400);
    expect((await start(mother, 501, true)).status).toBe(400);
    const order = (await start(mother, 1500)).data;
    expect(order).toMatchObject({ amount: 150_000, keyId: KEY });
    payments.set("pay_1", { id: "pay_1", order_id: order.orderId, amount: 150_000, currency: "INR", status: "authorized" });
    expect((await confirm(order.orderId, "pay_1", "0".repeat(64))).status).toBe(400);
    expect(await receipts()).toHaveLength(0);
    const event = { event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: order.orderId } } } };
    expect((await hook(`fees/${s.school.id}`, event, "not-the-secret")).status).toBe(400);
    const [a, b] = await Promise.all([confirm(order.orderId, "pay_1"), hook(`fees/${s.school.id}`, event)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await confirm(order.orderId, "pay_1")).data.receiptNumber).toBeTruthy();
    const all = await receipts();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ modeOfPayment: "ONLINE", referenceNo: "pay_1", collectedByUserId: null, paidByName: "Meena Parent" });
    expect(Number(all[0]!.amount)).toBe(1500);
  });

  it("refuses a payment of another amount and one that was not finished", async () => {
    const order = (await start(mother, 300)).data;
    payments.set("pay_2", { id: "pay_2", order_id: order.orderId, amount: 100, currency: "INR", status: "captured" });
    expect((await confirm(order.orderId, "pay_2")).status).toBe(400);
    payments.set("pay_3", { id: "pay_3", order_id: order.orderId, amount: 30_000, currency: "INR", status: "failed" });
    expect((await confirm(order.orderId, "pay_3")).status).toBe(402);
    expect(await receipts()).toHaveLength(1);
  });

  it("starts a plan once when its Razorpay link is paid, and closes the link of a voided invoice", async () => {
    const { billingService } = await import("../src/modules/billing/billing.service");
    const plan = await s.prisma.plan.findFirstOrThrow({ where: { planCode: "ENTERPRISE" } });
    const actor = { id: boss.id } as never;
    const issued = await billingService.issueInvoice(actor, { organizationId: s.org.id, planId: plan.id, amount: 5000 });
    const link = issued.paymentLink!;
    expect(link).toMatchObject({ provider: "RAZORPAY", url: "https://rzp.test/x" });
    const event = (amount_paid: number) => ({ event: "payment_link.paid", payload: { payment_link: { entity: { id: link.providerRef, amount_paid } }, payment: { entity: { id: "pay_plan" } } } });
    expect((await hook("plans", event(500_000), "bad")).status).toBe(400);
    expect((await hook("plans", event(100))).status).toBe(400);
    expect((await hook("plans", event(500_000))).status).toBe(200);
    expect((await hook("plans", event(500_000))).status).toBe(200);
    expect(await s.prisma.billingPayment.count({ where: { invoiceId: issued.invoice.id } })).toBe(1);
    expect(await s.prisma.organizationSubscription.count({ where: { organizationId: s.org.id, notes: `Paid via invoice ${issued.invoice.invoiceNumber}` } })).toBe(1);
    const second = await billingService.issueInvoice(actor, { organizationId: s.org.id, planId: plan.id, amount: 10 });
    await billingService.voidInvoice(actor, second.invoice.id);
    expect(cancelled).toEqual([`/payment_links/${second.paymentLink!.providerRef}/cancel`]);
  });
});
