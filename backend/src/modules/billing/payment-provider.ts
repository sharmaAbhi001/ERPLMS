import { randomBytes } from "crypto";
import { config } from "../../config";
import { AppError } from "../../common/AppError";
import { razorpay, toPaise } from "../../infrastructure/razorpay/razorpay.client";
import type { BillingInvoice } from "../../generated/prisma";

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

  async createPaymentLink(
    invoice: BillingInvoice & { plan?: { planName: string } },
  ): Promise<PaymentLinkCreateResult> {
    const { keyId, keySecret, webhookSecret } = config.razorpay;
    if (!keyId || !keySecret || !webhookSecret) {
      throw new AppError("Razorpay is not set up. Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET on the server.", 503);
    }
    const link = await razorpay.createPaymentLink(config.razorpay, {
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

export function getPaymentProvider(): PaymentProvider {
  if (config.billingProvider === "razorpay") {
    return new RazorpayPaymentProvider();
  }
  return new MockPaymentProvider();
}
