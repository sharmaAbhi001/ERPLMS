/** Runs against the local database filled by prisma/seed-org-test.ts; skipped without it. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthUser } from "../src/types/express";

const url = process.env.TEST_DATABASE_URL ?? "";
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

describe.skipIf(!local)("creating an organization from Super Admin", () => {
  let prisma: typeof import("../src/infrastructure/prisma/prisma.client").prisma;
  let service: typeof import("../src/modules/organizations/organizations.service").organizationsService;
  let billing: typeof import("../src/modules/billing/billing.service").billingService;
  const slug = `billing-test-${Date.now()}`;
  const actor = { id: 1, isSuperAdmin: true } as AuthUser;
  const input = (n: number, extra: object = {}) => ({
    owner: { email: `owner${n}@${slug}.test`, password: `Test-${slug}`, firstName: "Asha", lastName: "Rao", phoneNumber: "9000000000", designation: "Owner", address: "1 MG Road", city: "Pune", state: "Maharashtra", zipCode: "411001", country: "India" },
    organization: { name: `Billing test ${n}`, slug: `${slug}-${n}` },
    ...extra,
  });

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, REDIS_URL: "", RESEND_API_KEY: "" });
    ({ prisma } = await import("../src/infrastructure/prisma/prisma.client"));
    ({ organizationsService: service } = await import("../src/modules/organizations/organizations.service"));
    ({ billingService: billing } = await import("../src/modules/billing/billing.service"));
    actor.id = (await prisma.user.findFirstOrThrow()).id;
  });
  afterAll(async () => {
    await prisma?.organization.deleteMany({ where: { slug: { startsWith: slug } } });
    await prisma?.user.deleteMany({ where: { emailId: { endsWith: `@${slug}.test` } } });
    await prisma?.$disconnect();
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
});
