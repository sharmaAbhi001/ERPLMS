import { z } from "zod";
import { config } from "../../config";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { ifTableExists } from "../../common/optional-table";
import { openSecret, sealSecret } from "../../common/secret-box";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { razorpay, type RazorpayKeys } from "../../infrastructure/razorpay/razorpay.client";
import type { AuthUser } from "../../types/express";

/**
 * The platform's own Razorpay account. Subscription money goes here; school fees go to each
 * school's account (see fees/online-fees.ts). One saved on the Billing page wins over the
 * RAZORPAY_* server settings.
 */
const ID = 1;
const saved = () => ifTableExists(() => prisma.platformPaymentAccount.findUnique({ where: { id: ID } }), null);
const serverKeys = () => {
  const { keyId, keySecret, webhookSecret } = config.razorpay;
  return config.billingProvider === "razorpay" && keyId && keySecret && webhookSecret ? { keyId, keySecret, webhookSecret } : null;
};

export async function platformKeys(): Promise<(RazorpayKeys & { webhookSecret: string }) | null> {
  const a = await saved();
  return a ? { keyId: a.keyId, keySecret: openSecret(a.keySecretEnc), webhookSecret: openSecret(a.webhookSecretEnc) } : serverKeys();
}

/** The practice page marks an invoice paid without money, so it never runs in production or beside a real account. */
export async function practiceAllowed() {
  return config.env !== "production" && config.billingProvider === "mock" && !(await saved());
}

/** Stops early when an invoice could not be paid by anyone. */
export async function assertCanCollect() {
  if (!(await practiceAllowed()) && !(await platformKeys())) {
    throw new AppError("Connect Razorpay on the Billing page first, so this invoice can be paid.", 409);
  }
}

export async function getPlatformAccount() {
  const row = await saved();
  const keyId = row?.keyId ?? serverKeys()?.keyId ?? null;
  return {
    serverReady: config.paymentKeysSecret.length >= 32,
    keyId,
    testMode: keyId?.startsWith("rzp_test_") ?? false,
    hasWebhookSecret: Boolean(keyId),
    savedHere: Boolean(row),
    practice: await practiceAllowed(),
    openLinks: await prisma.billingPaymentLink.count({ where: { provider: "RAZORPAY", status: "PENDING" } }),
    webhookPath: "/api/payments/razorpay/plans",
  };
}

export async function savePlatformAccount(user: AuthUser, input: unknown) {
  const body = z
    .object({
      keyId: z.string().trim().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/, "The key ID starts with rzp_test_ or rzp_live_"),
      keySecret: z.string().trim().min(8).max(200).optional(),
      webhookSecret: z.string().trim().min(8, "Use at least 8 characters for the webhook secret").max(200).optional(),
    })
    .parse(input);
  const row = await prisma.platformPaymentAccount.findUnique({ where: { id: ID } });
  if (!body.keySecret && row?.keyId !== body.keyId) throw new AppError("Enter the key secret that belongs to this key ID", 400);
  if (!body.webhookSecret && !row) throw new AppError("Enter a webhook secret. Without it a paid invoice stays unpaid here.", 400);
  const keySecret = body.keySecret ?? openSecret(row!.keySecretEnc);
  await razorpay.checkKeys({ keyId: body.keyId, keySecret });
  const data = {
    keyId: body.keyId,
    keySecretEnc: sealSecret(keySecret),
    webhookSecretEnc: body.webhookSecret ? sealSecret(body.webhookSecret) : row!.webhookSecretEnc,
  };
  await prisma.platformPaymentAccount.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
  await writeAuditLog({
    action: "PLATFORM_PAYMENT_ACCOUNT_CHANGED",
    entityType: "PlatformPaymentAccount",
    entityId: ID,
    userId: user.id,
    metadata: { testMode: body.keyId.startsWith("rzp_test_") },
  });
  return getPlatformAccount();
}
