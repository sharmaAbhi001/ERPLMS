import type { Request, Response } from "express";
import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  rateLimit,
  requirePermission,
  requireSuperAdmin,
  sendSuccess,
} from "../../common";
import { billingService, issueInvoiceSchema } from "./billing.service";
import { getPlatformAccount, savePlatformAccount } from "./platform-account";

class BillingController {
  list = async (req: Request, res: Response) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const data = await billingService.listForSuperAdmin(status);
    return sendSuccess(res, data, "Billing invoices");
  };

  mine = async (req: Request, res: Response) => {
    const data = await billingService.listForOrg(req.user!);
    return sendSuccess(res, data, "Organization invoices");
  };

  issue = async (req: Request, res: Response) => {
    const body = issueInvoiceSchema.parse(req.body);
    const data = await billingService.issueInvoice(req.user!, {
      ...body,
      billingEmail: body.billingEmail || undefined,
    });
    const phone = data.invoice.billingPhone;
    const waText = `ERPLMS subscription invoice ${data.invoice.invoiceNumber} for ${data.invoice.organization?.name ?? "your organization"}. Amount: ₹${Number(data.invoice.amount).toLocaleString("en-IN")}. Pay here: ${data.paymentLink?.url ?? ""}`;
    return sendSuccess(
      res,
      {
        ...data,
        whatsappUrl: data.paymentLink
          ? billingService.whatsappShareUrl(phone, waText)
          : null,
      },
      "Invoice issued",
      201,
    );
  };

  voidInvoice = async (req: Request, res: Response) => {
    const data = await billingService.voidInvoice(req.user!, Number(req.params.id));
    return sendSuccess(res, data, "Invoice voided");
  };

  publicLink = async (req: Request, res: Response) => {
    const data = await billingService.getPublicByToken(req.params.token);
    return sendSuccess(
      res,
      {
        token: data.publicToken,
        status: data.status,
        url: data.url,
        invoice: {
          invoiceNumber: data.invoice.invoiceNumber,
          amount: data.invoice.amount,
          currency: data.invoice.currency,
          status: data.invoice.status,
          dueAt: data.invoice.dueAt,
          paidAt: data.invoice.paidAt,
          billingName: data.invoice.billingName,
          plan: data.invoice.plan,
          organization: data.invoice.organization,
        },
      },
      "Payment link",
    );
  };

  mockPay = async (req: Request, res: Response) => {
    const data = await billingService.mockPay(req.params.token);
    return sendSuccess(res, data, data.alreadyPaid ? "Already paid" : "Payment recorded");
  };
}

const c = new BillingController();
const router = Router();

router.get("/", authenticate, requireSuperAdmin, asyncHandler(c.list));
router.post("/issue", authenticate, requireSuperAdmin, asyncHandler(c.issue));
router.get("/account", authenticate, requireSuperAdmin, asyncHandler(async (_req, res) => sendSuccess(res, await getPlatformAccount(), "Subscription payments")));
router.put("/account", authenticate, requireSuperAdmin, asyncHandler(async (req, res) => sendSuccess(res, await savePlatformAccount(req.user!, req.body), "Razorpay is connected")));
router.get("/org/mine", authenticate, requirePermission("org.schools.read"), asyncHandler(c.mine));
// Public, unauthenticated: the payer is a billing contact, not a user of the app.
// Rate limited so the token space cannot be probed, and mock-pay additionally
// refuses to run unless the mock provider is the configured one (see mockPay).
const publicLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  key: (req) => `billing-public:${req.ip}`,
});
router.get("/public/:token", publicLimit, asyncHandler(c.publicLink));
router.post("/public/mock-pay/:token", publicLimit, asyncHandler(c.mockPay));
router.post("/:id/void", authenticate, requireSuperAdmin, asyncHandler(c.voidInvoice));

export const billingRoutes = router;
export { BillingController };
