import type { Request, Response } from "express";
import { AppError } from "../../common/AppError";
import { config } from "../../config";
import { signatureMatches, toPaise } from "../../infrastructure/razorpay/razorpay.client";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { billingService } from "./billing.service";

/** Razorpay tells us a plan invoice was paid. */
export async function planWebhook(req: Request, res: Response) {
  if (!req.rawBody || !signatureMatches(req.rawBody, req.headers["x-razorpay-signature"], config.razorpay.webhookSecret)) {
    throw new AppError("Signature not accepted", 400);
  }
  const link = req.body?.payload?.payment_link?.entity as { id?: string; amount_paid?: number } | undefined;
  const payment = req.body?.payload?.payment?.entity as { id?: string } | undefined;
  if (req.body?.event === "payment_link.paid" && link?.id && payment?.id) {
    const ours = await prisma.billingPaymentLink.findFirst({ where: { provider: "RAZORPAY", providerRef: link.id }, include: { invoice: true } });
    if (ours) {
      if (link.amount_paid !== toPaise(Number(ours.invoice.amount))) throw new AppError("Amount does not match the invoice", 400);
      await billingService.settleLink(ours.id, payment.id, { event: "payment_link.paid", paymentLink: link.id });
    }
  }
  res.json({ ok: true });
}
