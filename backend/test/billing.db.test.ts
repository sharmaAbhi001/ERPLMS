/** Runs against the local database filled by prisma/seed-org-test.ts; skipped without it. */
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthUser } from "../src/types/express";
import { openSchool, type TestSchool } from "./school-fixture";

/** The only test file that may touch the platform account: it is one row for the whole database. */
const KEY = "rzp_test_platform1";
const SECRET = "secret-of-the-platform";
const HOOK = "platform-hook";

const url = process.env.TEST_DATABASE_URL ?? "";
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

describe.skipIf(!local)("creating an organization from Super Admin", () => {
  let prisma: typeof import("../src/infrastructure/prisma/prisma.client").prisma;
  let service: typeof import("../src/modules/organizations/organizations.service").organizationsService;
  let billing: typeof import("../src/modules/billing/billing.service").billingService;
  let s: TestSchool;
  let razorpay: Server;
  let links = 0;
  const cancelled: string[] = [];
  const slug = `billing-test-${Date.now()}`;
  const actor = { id: 1, isSuperAdmin: true } as AuthUser;
  const input = (n: number, extra: object = {}) => ({
    owner: { email: `owner${n}@${slug}.test`, password: `Test-${slug}`, firstName: "Asha", lastName: "Rao", phoneNumber: "9000000000", designation: "Owner", address: "1 MG Road", city: "Pune", state: "Maharashtra", zipCode: "411001", country: "India" },
    organization: { name: `Billing test ${n}`, slug: `${slug}-${n}` },
    ...extra,
  });

  beforeAll(async () => {
    razorpay = createServer((req, res) => {
      const ok = req.headers.authorization === `Basic ${Buffer.from(`${KEY}:${SECRET}`).toString("base64")}`;
      if (req.url!.endsWith("/cancel")) cancelled.push(req.url!);
      const body = req.url === "/payment_links" ? { id: `plink_${slug}_${++links}`, short_url: "https://rzp.test/x" } : {};
      req.resume().on("end", () => res.writeHead(ok ? 200 : 401, { "content-type": "application/json" }).end(JSON.stringify(body)));
    }).listen(0);
    s = await openSchool({ BILLING_PROVIDER: "mock", RAZORPAY_API_URL: `http://127.0.0.1:${(razorpay.address() as AddressInfo).port}`, PAYMENT_KEYS_SECRET: "x".repeat(40) });
    ({ prisma } = await import("../src/infrastructure/prisma/prisma.client"));
    ({ organizationsService: service } = await import("../src/modules/organizations/organizations.service"));
    ({ billingService: billing } = await import("../src/modules/billing/billing.service"));
    actor.id = (await prisma.user.findFirstOrThrow()).id;
  });
  afterAll(async () => {
    await prisma?.organization.deleteMany({ where: { slug: { startsWith: slug } } });
    await prisma?.user.deleteMany({ where: { emailId: { endsWith: `@${slug}.test` } } });
    await prisma?.platformPaymentAccount.deleteMany({ where: { keyId: KEY } });
    razorpay?.close();
    await s?.close();
  });

  it("creates the owner, an active plan and a free invoice", async () => {
    const made = await service.createOrgOwner(actor, input(1));
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: made.organization.id },
      include: { members: true, orgSubscriptions: true, billingInvoices: true },
    });
    expect(org.members[0]?.membershipType).toBe("OWNER");
    expect(org.orgSubscriptions).toHaveLength(1);
    expect(org.billingInvoices[0]).toMatchObject({ status: "COMPLIMENTARY" });
  });

  it("issues a payable invoice with a payment link", async () => {
    const made = await service.createOrgOwner(actor, input(2, { billingMode: "COLLECT" }));
    const invoice = await prisma.billingInvoice.findFirstOrThrow({ where: { organizationId: made.organization.id }, include: { paymentLinks: true } });
    expect(invoice.status).toBe("ISSUED");
    expect(invoice.paymentLinks).toHaveLength(1);
  });

  it("never gives two invoices the same number", async () => {
    const org = await prisma.organization.findFirstOrThrow({ where: { slug: `${slug}-1` } });
    const plan = await prisma.plan.findFirstOrThrow({ where: { planCode: "STANDARD" } });
    const made = await Promise.all([1, 2, 3, 4].map(() => billing.issueInvoice(actor, { organizationId: org.id, planId: plan.id, amount: 100 })));
    expect(new Set(made.map((m) => m.invoice.invoiceNumber)).size).toBe(4);
  });

  it("lets only the Super Admin connect the platform's Razorpay, then stops the practice page", async () => {
    const boss = { id: actor.id, level: "PLATFORM", roles: ["SUPER_ADMIN"] };
    const owner = { id: actor.id, level: "ORGANIZATION", roles: ["ORG_OWNER"], permissions: ["org.schools.manage"] };
    const plan = await prisma.plan.findFirstOrThrow({ where: { planCode: "STANDARD" } });
    const practice = await billing.issueInvoice(actor, { organizationId: s.org.id, planId: plan.id, amount: 10 });
    const put = (who: typeof owner | typeof boss, extra = {}) => s.call(who, "PUT", "/billing/account", { keyId: KEY, keySecret: SECRET, webhookSecret: HOOK, ...extra });
    expect((await s.call(boss, "GET", "/billing/account")).data).toMatchObject({ practice: true, keyId: null });
    expect((await s.call(owner, "GET", "/billing/account")).status).toBe(403);
    expect((await put(owner)).status).toBe(403);
    expect((await put(boss, { keySecret: "wrong-secret" })).status).toBe(400);
    expect((await put(boss, { webhookSecret: undefined })).status).toBe(400);
    const done = await put(boss);
    expect(done.data).toMatchObject({ practice: false, keyId: KEY, testMode: true, savedHere: true });
    expect(JSON.stringify(done.data)).not.toContain(SECRET);
    const row = await prisma.platformPaymentAccount.findUniqueOrThrow({ where: { id: 1 } });
    expect(row.keySecretEnc + row.webhookSecretEnc).not.toMatch(new RegExp(`${SECRET}|${HOOK}`));
    expect((await fetch(`${s.base}/billing/public/mock-pay/${practice.paymentLink!.publicToken}`, { method: "POST" })).status).toBe(400);
    expect((await prisma.billingInvoice.findUniqueOrThrow({ where: { id: practice.invoice.id } })).status).toBe("ISSUED");
  });

  it("starts a plan once when its Razorpay link is paid, and closes the link of a voided invoice", async () => {
    const hook = (body: unknown, secret = HOOK) => {
      const text = JSON.stringify(body);
      return fetch(`${s.base}/payments/razorpay/plans`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": createHmac("sha256", secret).update(text).digest("hex") }, body: text });
    };
    const plan = await prisma.plan.findFirstOrThrow({ where: { planCode: "ENTERPRISE" } });
    const issued = await billing.issueInvoice(actor, { organizationId: s.org.id, planId: plan.id, amount: 5000 });
    const link = issued.paymentLink!;
    expect(link).toMatchObject({ provider: "RAZORPAY", url: "https://rzp.test/x" });
    const event = (amount_paid: number) => ({ event: "payment_link.paid", payload: { payment_link: { entity: { id: link.providerRef, amount_paid } }, payment: { entity: { id: `pay_${slug}` } } } });
    expect((await hook(event(500_000), "not-the-secret")).status).toBe(400);
    expect((await hook(event(100))).status).toBe(400);
    expect((await hook(event(500_000))).status).toBe(200);
    expect((await hook(event(500_000))).status).toBe(200);
    expect(await prisma.billingPayment.count({ where: { invoiceId: issued.invoice.id } })).toBe(1);
    expect(await prisma.organizationSubscription.count({ where: { organizationId: s.org.id, notes: `Paid via invoice ${issued.invoice.invoiceNumber}` } })).toBe(1);
    const second = await billing.issueInvoice(actor, { organizationId: s.org.id, planId: plan.id, amount: 10 });
    await billing.voidInvoice(actor, second.invoice.id);
    expect(cancelled).toEqual([`/payment_links/${second.paymentLink!.providerRef}/cancel`]);
  });
});
