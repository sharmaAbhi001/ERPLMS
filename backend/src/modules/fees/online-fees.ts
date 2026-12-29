import type { Request, Response } from "express";
import { z } from "zod";
import { config } from "../../config";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { razorpay, signatureMatches, toPaise, type RazorpayKeys } from "../../infrastructure/razorpay/razorpay.client";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { ifTableExists } from "../../common/optional-table";
import { assertEnrollmentReadable, assertSchoolAccess, isPortalActor } from "../../common/schoolAccess";
import { openSecret, sealSecret } from "../../common/secret-box";
import type { AuthUser } from "../../types/express";
import { feesService } from "./fees.service";

/**
 * Families pay into the school's own Razorpay account, so each school saves its own key.
 * The browser never decides that something was paid: we ask Razorpay for the payment.
 */
const id = z.number().int().positive();
const account = (schoolId: number) => ifTableExists(() => prisma.schoolPaymentAccount.findUnique({ where: { schoolId } }), null);

export async function getPaymentAccount(user: AuthUser, schoolId: number) {
  await assertSchoolAccess(user, schoolId);
  const a = await account(schoolId);
  return {
    serverReady: config.paymentKeysSecret.length >= 32,
    enabled: a?.enabled ?? false,
    keyId: a?.keyId ?? null,
    testMode: a?.keyId.startsWith("rzp_test_") ?? false,
    hasWebhookSecret: Boolean(a?.webhookSecretEnc),
    webhookPath: `/api/payments/razorpay/fees/${schoolId}`,
  };
}

export async function savePaymentAccount(user: AuthUser, input: unknown) {
  const body = z
    .object({
      schoolId: id,
      enabled: z.boolean(),
      keyId: z.string().trim().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/, "The key ID starts with rzp_test_ or rzp_live_"),
      keySecret: z.string().trim().min(8).max(200).optional(),
      webhookSecret: z.string().trim().min(8, "Use at least 8 characters for the webhook secret").max(200).optional(),
    })
    .parse(input);
  const school = await assertSchoolAccess(user, body.schoolId);
  const saved = await prisma.schoolPaymentAccount.findUnique({ where: { schoolId: body.schoolId } });
  if (!body.keySecret && saved?.keyId !== body.keyId) throw new AppError("Enter the key secret that belongs to this key ID", 400);
  const keySecret = body.keySecret ?? openSecret(saved!.keySecretEnc);
  if (body.enabled) await razorpay.checkKeys({ keyId: body.keyId, keySecret });
  const data = {
    enabled: body.enabled,
    keyId: body.keyId,
    keySecretEnc: sealSecret(keySecret),
    ...(body.webhookSecret ? { webhookSecretEnc: sealSecret(body.webhookSecret) } : {}),
  };
  await prisma.schoolPaymentAccount.upsert({ where: { schoolId: body.schoolId }, create: { schoolId: body.schoolId, ...data }, update: data });
  await writeAuditLog({
    action: "ONLINE_PAYMENT_SETTINGS_CHANGED",
    entityType: "SchoolPaymentAccount",
    entityId: body.schoolId,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId: body.schoolId, enabled: body.enabled, keyChanged: saved?.keyId !== body.keyId || Boolean(body.keySecret) },
  });
  return getPaymentAccount(user, body.schoolId);
}

/** What a family can pay online for one child, exam fees apart because they are paid apart. */
export async function onlineStatus(user: AuthUser, schoolId: number, enrollmentId: number) {
  await assertEnrollmentReadable(user, enrollmentId, schoolId, []);
  const a = await account(schoolId);
  if (!a?.enabled) return { enabled: false as const };
  return { enabled: true as const, keyId: a.keyId, ...(await feesService.openAmounts(enrollmentId)) };
}

async function keysOf(schoolId: number): Promise<RazorpayKeys> {
  const a = await account(schoolId);
  if (!a) throw new AppError("This school does not take online payments", 409);
  return { keyId: a.keyId, keySecret: openSecret(a.keySecretEnc) };
}

export async function startOnlinePayment(user: AuthUser, input: unknown) {
  const body = z.object({ schoolId: id, studentEnrollmentId: id, amount: z.number().min(1, "Pay at least ₹1").multipleOf(0.01), examOnly: z.boolean().default(false) }).parse(input);
  if (!isPortalActor(user)) throw new AppError("Only a student or parent can pay online", 403);
  const status = await onlineStatus(user, body.schoolId, body.studentEnrollmentId);
  if (!status.enabled) throw new AppError("This school does not take online payments yet. Please pay at the school office.", 409);
  const open = body.examOnly ? status.exam : status.fees;
  if (body.amount > open + 0.001) throw new AppError(`Only ₹${open.toLocaleString("en-IN")} is left to pay`, 400);
  const order = await razorpay.createOrder(await keysOf(body.schoolId), {
    amount: body.amount,
    receipt: `fee-${body.studentEnrollmentId}-${Date.now()}`,
    notes: { enrollment: String(body.studentEnrollmentId) },
  });
  await prisma.onlineFeePayment.create({
    data: { schoolId: body.schoolId, studentEnrollmentId: body.studentEnrollmentId, amount: body.amount, examOnly: body.examOnly, orderId: order.id, startedByUserId: user.id },
  });
  return { orderId: order.id, keyId: status.keyId, amount: toPaise(body.amount), currency: "INR" };
}

const receiptOf = (feePaymentId: number | null) =>
  feePaymentId ? prisma.feePayment.findUnique({ where: { id: feePaymentId }, select: { receiptNumber: true, amount: true } }) : null;

/** Writes the receipt once, whether the browser or the webhook gets here first. */
async function settle(orderId: string, paymentId: string) {
  const online = await prisma.onlineFeePayment.findUnique({ where: { orderId } });
  if (!online) return null;
  if (online.status === "PAID") {
    if (online.providerPaymentId !== paymentId) console.warn(`Razorpay order ${orderId} has a second payment ${paymentId}; refund it in Razorpay`);
    return receiptOf(online.feePaymentId);
  }
  const keys = await keysOf(online.schoolId);
  let payment = await razorpay.getPayment(keys, paymentId);
  const paise = toPaise(Number(online.amount));
  if (payment.order_id !== orderId || payment.amount !== paise || payment.currency !== "INR") throw new AppError("This payment does not match the fee", 400);
  if (payment.status === "authorized") {
    // The webhook and the browser can both try this; the loser reads the result again.
    payment = await razorpay.capture(keys, paymentId, paise).catch(() => razorpay.getPayment(keys, paymentId));
  }
  if (payment.status !== "captured") throw new AppError("Razorpay has not confirmed this payment yet", 402);
  const done = await feesService.postOnlinePayment({
    onlinePaymentId: online.id,
    providerPaymentId: paymentId,
    schoolId: online.schoolId,
    studentEnrollmentId: online.studentEnrollmentId,
    amount: Number(online.amount),
    examOnly: online.examOnly,
    payerUserId: online.startedByUserId,
  });
  return done ?? receiptOf((await prisma.onlineFeePayment.findUniqueOrThrow({ where: { orderId } })).feePaymentId);
}

export async function confirmOnlinePayment(user: AuthUser, input: unknown) {
  const body = z.object({ schoolId: id, orderId: z.string().min(1).max(64), paymentId: z.string().min(1).max(64), signature: z.string().min(1).max(256) }).parse(input);
  const online = await prisma.onlineFeePayment.findUnique({ where: { orderId: body.orderId } });
  if (!online || online.schoolId !== body.schoolId) throw new AppError("Payment not found", 404);
  await assertEnrollmentReadable(user, online.studentEnrollmentId, online.schoolId, []);
  if (!signatureMatches(`${body.orderId}|${body.paymentId}`, body.signature, (await keysOf(online.schoolId)).keySecret)) {
    throw new AppError("This payment could not be checked", 400);
  }
  const receipt = await settle(body.orderId, body.paymentId);
  return { receiptNumber: receipt?.receiptNumber ?? null, amount: Number(online.amount) };
}

/** Razorpay calls this, so a payment counts even when the family closes the page early. */
export async function feeWebhook(req: Request, res: Response) {
  const schoolId = Number(req.params.schoolId);
  const a = Number.isInteger(schoolId) && schoolId > 0 ? await account(schoolId) : null;
  if (!a?.webhookSecretEnc || !req.rawBody || !signatureMatches(req.rawBody, req.headers["x-razorpay-signature"], openSecret(a.webhookSecretEnc))) {
    throw new AppError("Signature not accepted", 400);
  }
  const payment = req.body?.payload?.payment?.entity as { id?: string; order_id?: string } | undefined;
  const wanted = ["payment.authorized", "payment.captured", "order.paid"].includes(req.body?.event);
  if (wanted && payment?.id && payment.order_id) {
    const online = await prisma.onlineFeePayment.findUnique({ where: { orderId: payment.order_id }, select: { schoolId: true } });
    if (online?.schoolId === schoolId) await settle(payment.order_id, payment.id);
  }
  res.json({ ok: true });
}
