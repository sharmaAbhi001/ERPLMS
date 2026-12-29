import { randomBytes } from "crypto";
import { config } from "../../config";
import { AppError } from "../../common/AppError";
import { razorpay, toPaise, type RazorpayKeys } from "../../infrastructure/razorpay/razorpay.client";
import type { BillingInvoice } from "../../generated/prisma";
import { platformKeys, practiceAllowed } from "./platform-account";

export type PaymentLinkCreateResult = {
  url: string;
  providerRef: string;
  publicToken: string;
  provider: "MOCK" | "RAZORPAY";
};

export interface PaymentProvider {
  readonly name: "MOCK" | "RAZORPAY";
  createPaymentLink(invoice: BillingInvoice & { plan?: { planName: string } }): Promise<PaymentLinkCreateResult>;
}

export class MockPaymentProvider implements PaymentProvider {
  readonly name = "MOCK" as const;

  async createPaymentLink(
    invoice: BillingInvoice & { plan?: { planName: string } },
  ): Promise<PaymentLinkCreateResult> {
    const publicToken = randomBytes(24).toString("base64url");
    const url = `${config.frontendUrl}/pay/${publicToken}`;
    return {
      url,
      providerRef: `mock_${invoice.id}_${Date.now()}`,
      publicToken,
      provider: "MOCK",
    };
  }
}

/** Razorpay Payment Links, paid into the platform's own account. The webhook settles them. */
export class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = "RAZORPAY" as const;
  constructor(private readonly keys: RazorpayKeys) {}

  async createPaymentLink(
    invoice: BillingInvoice & { plan?: { planName: string } },
  ): Promise<PaymentLinkCreateResult> {
    const link = await razorpay.createPaymentLink(this.keys, {
      amount: toPaise(Number(invoice.amount)),
      currency: "INR",
      reference_id: invoice.invoiceNumber,
      description: `${invoice.plan?.planName ?? "Plan"}, invoice ${invoice.invoiceNumber}`,
      customer: {
        ...(invoice.billingName ? { name: invoice.billingName } : {}),
        ...(invoice.billingPhone ? { contact: invoice.billingPhone } : {}),
        ...(invoice.billingEmail ? { email: invoice.billingEmail } : {}),
      },
      notify: { sms: false, email: false },
      ...(invoice.dueAt ? { expire_by: Math.floor(invoice.dueAt.getTime() / 1000) } : {}),
    });
    return { url: link.short_url, providerRef: link.id, publicToken: randomBytes(24).toString("base64url"), provider: "RAZORPAY" };
  }
}

export async function getPaymentProvider(): Promise<PaymentProvider> {
  const keys = await platformKeys();
  if (keys) return new RazorpayPaymentProvider(keys);
  if (await practiceAllowed()) return new MockPaymentProvider();
  throw new AppError("Connect Razorpay on the Billing page first, so this invoice can be paid.", 409);
}
