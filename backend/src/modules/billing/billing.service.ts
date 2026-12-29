import { z } from "zod";
import type { Prisma } from "../../generated/prisma";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { activateOrgPlan } from "../../common/entitlements";
import { assertOrgAccess, getUserOrgId } from "../../common/tenant";
import type { AuthUser } from "../../types/express";
import { razorpay } from "../../infrastructure/razorpay/razorpay.client";
import { getPaymentProvider } from "./payment-provider";
import { platformKeys, practiceAllowed } from "./platform-account";

/**
 * Allocates the next invoice number atomically.
 *
 * A read-max-then-increment would hand the same number to two concurrent issues.
 * `pg_advisory_xact_lock` serialises the allocation for the year and releases on
 * commit. The caller must therefore insert the invoice inside the same transaction,
 * otherwise the lock is gone before the number is actually claimed.
 */
async function nextInvoiceNumber(tx: Prisma.TransactionClient) {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  // $executeRaw, not $queryRaw: the function returns void, which $queryRaw cannot read.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`billing_invoice_no:${year}`}))`;
  const rows = await tx.$queryRaw<Array<{ maxSeq: number | null }>>`
    SELECT MAX(CAST(split_part("invoiceNumber", '-', 3) AS INTEGER)) AS "maxSeq"
    FROM "BillingInvoice"
    WHERE "invoiceNumber" ~ ${`^${prefix}[0-9]+$`}
  `;
  const next = Number(rows[0]?.maxSeq ?? 0) + 1;
  return `${prefix}${String(next).padStart(5, "0")}`;
}

export class BillingService {
  async listForSuperAdmin(status?: string) {
    return prisma.billingInvoice.findMany({
      where: status ? { status: status as never } : undefined,
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        plan: { select: { id: true, planCode: true, planName: true } },
        paymentLinks: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }

  async listForOrg(user: AuthUser) {
    const orgId = getUserOrgId(user);
    assertOrgAccess(user, orgId);
    return prisma.billingInvoice.findMany({
      where: { organizationId: orgId },
      include: {
        plan: {
          select: { id: true, planCode: true, planName: true, planPrice: true },
        },
        paymentLinks: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async issueInvoice(
    actor: AuthUser,
    input: {
      organizationId: number;
      planId: number;
      amount: number;
      durationDays?: number;
      billingName?: string;
      billingPhone?: string;
      billingEmail?: string;
      notes?: string;
      complimentary?: boolean;
    },
  ) {
    const plan = await prisma.plan.findUnique({ where: { id: input.planId } });
    if (!plan || plan.isDeleted) throw new AppError("Plan not found", 404);

    const org = await prisma.organization.findUnique({
      where: { id: input.organizationId },
    });
    if (!org) throw new AppError("Organization not found", 404);

    const dueAt = new Date();
    dueAt.setDate(dueAt.getDate() + 14);

    if (input.complimentary || input.amount <= 0) {
      const invoice = await prisma.$transaction(async (tx) =>
        tx.billingInvoice.create({
          data: {
            organizationId: input.organizationId,
            planId: plan.id,
            invoiceNumber: await nextInvoiceNumber(tx),
            amount: 0,
            status: "COMPLIMENTARY",
            dueAt,
            paidAt: new Date(),
            billingName: input.billingName,
            billingPhone: input.billingPhone,
            billingEmail: input.billingEmail,
            createdByUserId: actor.id,
            notes: input.notes ?? "Complimentary / trial",
            durationDays: input.durationDays ?? plan.durationInDays,
          },
          include: {
            plan: true,
            organization: { select: { id: true, name: true, slug: true } },
          },
        }),
      );
      await activateOrgPlan({
        organizationId: input.organizationId,
        planId: plan.id,
        durationDays: invoice.durationDays,
        notes: "Complimentary activation",
      });
      await writeAuditLog({
        action: "BILLING_INVOICE_COMPLIMENTARY",
        entityType: "BillingInvoice",
        entityId: invoice.id,
        userId: actor.id,
        organizationId: input.organizationId,
        metadata: { planCode: plan.planCode },
      });
      return { invoice, paymentLink: null as null };
    }

    const invoice = await prisma.$transaction(async (tx) =>
      tx.billingInvoice.create({
        data: {
          organizationId: input.organizationId,
          planId: plan.id,
          invoiceNumber: await nextInvoiceNumber(tx),
          amount: input.amount,
          status: "ISSUED",
          dueAt,
          billingName: input.billingName,
          billingPhone: input.billingPhone,
          billingEmail: input.billingEmail,
          createdByUserId: actor.id,
          notes: input.notes,
          durationDays: input.durationDays ?? plan.durationInDays,
        },
        include: {
          plan: true,
          organization: { select: { id: true, name: true, slug: true } },
        },
      }),
    );

    let created;
    try {
      created = await (await getPaymentProvider()).createPaymentLink(invoice);
    } catch (error) {
      // Nobody could pay it, so it must not stay open.
      await prisma.billingInvoice.update({ where: { id: invoice.id }, data: { status: "VOID" } });
      throw error;
    }
    const paymentLink = await prisma.billingPaymentLink.create({
      data: {
        invoiceId: invoice.id,
        provider: created.provider,
        providerRef: created.providerRef,
        publicToken: created.publicToken,
        url: created.url,
        status: "PENDING",
        expiresAt: dueAt,
      },
    });

    await writeAuditLog({
      action: "BILLING_INVOICE_ISSUED",
      entityType: "BillingInvoice",
      entityId: invoice.id,
      userId: actor.id,
      organizationId: input.organizationId,
      metadata: {
        planCode: plan.planCode,
        amount: input.amount,
        url: paymentLink.url,
      },
    });

    return { invoice, paymentLink };
  }

  async getPublicByToken(token: string) {
    const link = await prisma.billingPaymentLink.findUnique({
      where: { publicToken: token },
      include: {
        invoice: {
          include: {
            plan: true,
            organization: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    if (!link) throw new AppError("Payment link not found", 404);
    return link;
  }

  /**
   * Settles an invoice without taking any money. This is a simulator for the mock
   * provider only -- it is unauthenticated by design (the payer is not a user of the
   * app), so it must refuse to run anywhere a real payment could have been expected.
   */
  async mockPay(token: string) {
    if (!(await practiceAllowed())) {
      throw new AppError(
        "This payment link must be settled through the payment provider",
        400,
      );
    }
    const link = await this.getPublicByToken(token);
    if (link.provider !== "MOCK") {
      throw new AppError(
        "This payment link must be settled through the payment provider",
        400,
      );
    }
    if (
      link.status === "PAID" ||
      link.invoice.status === "PAID" ||
      link.invoice.status === "COMPLIMENTARY"
    ) {
      return { invoice: link.invoice, alreadyPaid: true };
    }
    if (link.status !== "PENDING") {
      throw new AppError("Payment link is no longer valid", 400);
    }
    if (link.expiresAt && link.expiresAt < new Date()) {
      await prisma.billingPaymentLink.update({
        where: { id: link.id },
        data: { status: "EXPIRED" },
      });
      throw new AppError("Payment link expired", 400);
    }

    await this.settleLink(link.id, `mock_pay_${link.id}_${Date.now()}`, { source: "mock" });

    const invoice = await prisma.billingInvoice.findUnique({
      where: { id: link.invoiceId },
      include: {
        plan: true,
        organization: { select: { id: true, name: true, slug: true } },
        paymentLinks: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    return { invoice, alreadyPaid: false };
  }

  /** Marks the invoice paid and starts the plan. Safe when the same news arrives twice. */
  async settleLink(linkId: number, providerPaymentId: string, rawPayload: Prisma.InputJsonObject) {
    const link = await prisma.billingPaymentLink.findUniqueOrThrow({ where: { id: linkId }, include: { invoice: true } });
    const paidAt = new Date();
    const first = await prisma.$transaction(async (tx) => {
      const claimed = await tx.billingPaymentLink.updateMany({ where: { id: linkId, status: { not: "PAID" } }, data: { status: "PAID" } });
      if (!claimed.count) return false;
      await tx.billingInvoice.update({ where: { id: link.invoiceId }, data: { status: "PAID", paidAt } });
      await tx.billingPayment.create({
        data: { invoiceId: link.invoiceId, paymentLinkId: linkId, provider: link.provider, providerPaymentId, amount: link.invoice.amount, status: "PAID", paidAt, rawPayload },
      });
      return true;
    });

    // If the server stopped between the two steps, Razorpay's next try still starts the plan.
    const { organizationId, planId, durationDays, invoiceNumber } = link.invoice;
    const notes = `Paid via invoice ${invoiceNumber}`;
    if (first || !(await prisma.organizationSubscription.findFirst({ where: { organizationId, notes }, select: { id: true } }))) {
      await activateOrgPlan({ organizationId, planId, durationDays, notes });
    }
    if (first) {
      await writeAuditLog({ action: "BILLING_INVOICE_PAID", entityType: "BillingInvoice", entityId: link.invoiceId, organizationId, metadata: { provider: link.provider, invoiceNumber } });
    }
  }

  async voidInvoice(actor: AuthUser, invoiceId: number) {
    const invoice = await prisma.billingInvoice.findUnique({
      where: { id: invoiceId },
    });
    if (!invoice) throw new AppError("Invoice not found", 404);
    if (invoice.status === "PAID" || invoice.status === "COMPLIMENTARY") {
      throw new AppError("Cannot void a paid invoice", 400);
    }
    // Close it at Razorpay first, or the customer could still pay a cancelled invoice.
    const open = await prisma.billingPaymentLink.findMany({ where: { invoiceId, status: "PENDING", provider: "RAZORPAY" } });
    if (open.length) {
      const keys = await platformKeys();
      if (!keys) throw new AppError("Connect Razorpay on the Billing page first, so the payment link can be closed.", 409);
      for (const link of open) if (link.providerRef) await razorpay.cancelPaymentLink(keys, link.providerRef);
    }
    const updated = await prisma.billingInvoice.update({
      where: { id: invoiceId },
      data: { status: "VOID" },
    });
    await prisma.billingPaymentLink.updateMany({
      where: { invoiceId, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    await writeAuditLog({
      action: "BILLING_INVOICE_VOID",
      entityType: "BillingInvoice",
      entityId: invoiceId,
      userId: actor.id,
      organizationId: invoice.organizationId,
    });
    return updated;
  }

  whatsappShareUrl(phone: string | null | undefined, text: string) {
    const digits = String(phone ?? "").replace(/\D/g, "");
    if (!digits) return null;
    const withCountry = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`;
  }
}

export const billingService = new BillingService();

export const issueInvoiceSchema = z.object({
  organizationId: z.number().int().positive(),
  planId: z.number().int().positive(),
  amount: z.number().nonnegative(),
  durationDays: z.number().int().positive().optional(),
  billingName: z.string().optional(),
  billingPhone: z.string().optional(),
  billingEmail: z.string().email().optional().or(z.literal("")),
  notes: z.string().optional(),
  complimentary: z.boolean().optional(),
});
