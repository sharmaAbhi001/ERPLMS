import { randomBytes } from "crypto";
import { config } from "../../config";
import { AppError } from "../../common/AppError";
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

/**
 * Placeholder for Razorpay Payment Links. Not implemented yet.
 *
 * This deliberately fails loudly rather than falling back to a mock link. The old
 * fallback minted a MOCK-style token but labelled it RAZORPAY, so selecting the
 * "real" provider still produced a link that `mockPay` would settle for free.
 * An unimplemented payment provider must never look like a working one.
 */
export class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = "RAZORPAY" as const;

  async createPaymentLink(
    _invoice: BillingInvoice & { plan?: { planName: string } },
  ): Promise<PaymentLinkCreateResult> {
    throw new AppError(
      "Razorpay is not configured. Set BILLING_PROVIDER=mock for non-production use, " +
        "or finish the Razorpay integration before issuing invoices.",
      501,
    );
  }
}

export function getPaymentProvider(): PaymentProvider {
  if (config.billingProvider === "razorpay") {
    return new RazorpayPaymentProvider();
  }
  return new MockPaymentProvider();
}
