import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../common";
import { overdueFamilies, sendFeeReminders } from "./fee-reminders";
import { feesService } from "./fees.service";

/**
 * HTTP adapter layer for Fees.
 */
export class FeesController {
  constructor(private readonly service = feesService) {}

  // Legacy
  listCategories = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const data = await this.service.listCategories(req.user!, schoolId);
    return sendSuccess(res, data, "Fee categories");
  };

  createCategory = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        categoryName: z.string().min(1),
        categoryCode: z.string().min(1),
        categoryDescription: z.string().optional(),
      })
      .parse(req.body);
    const data = await this.service.createCategory(req.user!, body);
    return sendSuccess(res, data, "Fee category created", 201);
  };

  createLegacyStructure = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        feeCategoryId: z.number().int().positive(),
        structureName: z.string().min(1),
        structureCode: z.string().min(1),
        structureDescription: z.string().optional(),
        amount: z.coerce.number().positive(),
      })
      .parse(req.body);
    const data = await this.service.createLegacyStructure(req.user!, body);
    return sendSuccess(res, data, "Fee structure created", 201);
  };

  listInvoices = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const data = await this.service.listInvoices(req.user!, schoolId);
    return sendSuccess(res, data, "Fee invoices");
  };

  createInvoice = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
        feeStructureId: z.number().int().positive(),
        invoiceNumber: z.string().min(1),
        invoiceDate: z.coerce.date().optional(),
        invoiceAmount: z.coerce.number().positive().optional(),
        modeOfPayment: z
          .enum(["CASH", "CHEQUE", "ONLINE", "CREDIT_CARD", "DEBIT_CARD"])
          .optional(),
        invoiceStatus: z
          .enum(["PENDING", "PAID", "PARTIALLY_PAID", "CANCELLED"])
          .optional(),
      })
      .parse(req.body);
    const data = await this.service.createInvoice(req.user!, body);
    return sendSuccess(res, data, "Invoice created", 201);
  };

  markInvoicePaid = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const data = await this.service.markInvoicePaid(req.user!, id);
    return sendSuccess(res, data, "Invoice marked paid");
  };

  // Class fee structure
  listClassStructures = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    const data = await this.service.listClassStructures(
      req.user!,
      schoolId,
      academicYearId,
    );
    return sendSuccess(res, data, "Class fee structures");
  };

  getClassStructure = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    const classId = Number(req.query.classId);
    const data = await this.service.getClassStructure(
      req.user!,
      schoolId,
      academicYearId,
      classId,
    );
    return sendSuccess(res, data, "Class fee structure");
  };

  upsertClassStructure = async (req: Request, res: Response) => {
    const data = await this.service.upsertClassStructure(req.user!, req.body);
    return sendSuccess(res, data, "Class fee structure saved");
  };

  backfillAssignments = async (req: Request, res: Response) => {
    const data = await this.service.backfillAssignments(req.user!, req.body);
    return sendSuccess(res, data, "Fee assignments backfilled");
  };

  paymentBoard = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    const classId = Number(req.query.classId);
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const sectionId =
      req.query.sectionId != null && String(req.query.sectionId) !== ""
        ? Number(req.query.sectionId)
        : undefined;
    const data = await this.service.paymentBoard(
      req.user!,
      schoolId,
      academicYearId,
      classId,
      q,
      sectionId,
    );
    return sendSuccess(res, data, "Fee payment board");
  };

  recordPayment = async (req: Request, res: Response) => {
    const data = await this.service.recordPayment(req.user!, req.body, false, req);
    return sendSuccess(res, data, "Payment recorded", 201);
  };

  recordExamPayment = async (req: Request, res: Response) => {
    const data = await this.service.recordPayment(req.user!, req.body, true, req);
    return sendSuccess(res, data, "Exam payment recorded", 201);
  };

  paymentHistory = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const enrollmentId = Number(req.query.enrollmentId);
    const data = await this.service.paymentHistory(
      req.user!,
      schoolId,
      enrollmentId,
    );
    return sendSuccess(res, data, "Payment history");
  };

  getReceipt = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const id = Number(req.params.id);
    const data = await this.service.getReceipt(req.user!, schoolId, id);
    return sendSuccess(res, data, "Payment receipt");
  };

  getSettings = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const data = await this.service.getSettings(req.user!, schoolId);
    return sendSuccess(res, data, "Fee receipt settings");
  };

  updateSettings = async (req: Request, res: Response) => {
    const data = await this.service.updateSettings(req.user!, req.body);
    return sendSuccess(res, data, "Fee receipt settings saved");
  };

  myFees = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    const data = await this.service.myFees(req.user!, schoolId, academicYearId);
    return sendSuccess(res, data, "My fees");
  };

  applyConcession = async (req: Request, res: Response) => {
    const data = await this.service.applyConcession(req.user!, req.body);
    return sendSuccess(res, data, "Concession applied", 201);
  };

  applyRefund = async (req: Request, res: Response) => {
    const data = await this.service.applyRefund(req.user!, req.body);
    return sendSuccess(res, data, "Refund recorded", 201);
  };

  reportSummary = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    const data = await this.service.reportSummary(req.user!, schoolId, academicYearId);
    return sendSuccess(res, data, "Fee report summary");
  };

  reportPayments = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    const classId =
      req.query.classId != null && String(req.query.classId) !== ""
        ? Number(req.query.classId)
        : undefined;
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const from =
      typeof req.query.from === "string" && req.query.from
        ? new Date(req.query.from)
        : undefined;
    const to =
      typeof req.query.to === "string" && req.query.to ? new Date(req.query.to) : undefined;
    if (to && !Number.isNaN(to.getTime())) {
      to.setHours(23, 59, 59, 999);
    }
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 20) || 20));
    const data = await this.service.reportPayments(req.user!, schoolId, academicYearId, {
      classId: classId && Number.isFinite(classId) ? classId : undefined,
      q,
      from: from && !Number.isNaN(from.getTime()) ? from : undefined,
      to: to && !Number.isNaN(to.getTime()) ? to : undefined,
      page,
      pageSize,
    });
    return sendSuccess(res, data, "Fee payment history");
  };

  reportOverdue = async (req: Request, res: Response) => {
    const query = z
      .object({ schoolId: z.coerce.number().int().positive(), academicYearId: z.coerce.number().int().positive() })
      .parse(req.query);
    return sendSuccess(res, await overdueFamilies(req.user!, query.schoolId, query.academicYearId), "Overdue fees");
  };

  sendReminders = async (req: Request, res: Response) => {
    return sendSuccess(res, await sendFeeReminders(req.user!, req.body), "Reminders sent", 201);
  };

  reportAging = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = Number(req.query.academicYearId);
    const data = await this.service.reportAging(req.user!, schoolId, academicYearId);
    return sendSuccess(res, data, "Fee aging");
  };
}

export const feesController = new FeesController();
