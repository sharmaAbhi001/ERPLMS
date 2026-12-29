import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireModule,
  sendSuccess,
  AppError,
  emitDomainEvent,
  notifyUsers,
  plainDay,
  writeAuditLog,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import {
  computeSlip,
  daysInMonth,
  DEFAULT_PF,
  monthBounds,
  monthlyGross,
  overlapDays,
  type PfSettings,
  type Structure,
} from "./payroll.calc";

/**
 * HR (employees, salary structures, leave) and payroll (monthly runs with PF).
 *
 * Teachers and non-teaching staff with a login are pulled in by "sync", which links
 * HrEmployee.userId to their account so they can see their own payslips and leave
 * under /api/me. Approved UNPAID leave becomes loss-of-pay days in a run.
 */

const n = (d: Prisma.Decimal | number | null | undefined) => (d == null ? 0 : Number(d));
const LEAVE_TYPES = ["CASUAL", "SICK", "EARNED", "UNPAID", "MATERNITY", "OTHER"] as const;

function schoolIdOf(req: Request) {
  const v = Number(req.query.schoolId ?? req.body?.schoolId);
  if (!Number.isInteger(v) || v <= 0) throw new AppError("schoolId required", 400);
  return v;
}

export async function pfSettingsFor(schoolId: number): Promise<PfSettings & { schoolId: number }> {
  const s = await prisma.payrollSettings.findUnique({ where: { schoolId } });
  if (!s) return { ...DEFAULT_PF, schoolId };
  return {
    schoolId,
    pfEnabled: s.pfEnabled,
    pfEmployeeRate: n(s.pfEmployeeRate),
    pfEmployerRate: n(s.pfEmployerRate),
    pfWageCeiling: n(s.pfWageCeiling),
    pfCapAtCeiling: s.pfCapAtCeiling,
  };
}

function structureOf(e: {
  basicPay: Prisma.Decimal;
  hra: Prisma.Decimal;
  da: Prisma.Decimal;
  conveyance: Prisma.Decimal;
  specialAllowance: Prisma.Decimal;
  otherAllowance: Prisma.Decimal;
  pfApplicable: boolean;
}): Structure {
  return {
    basicPay: n(e.basicPay),
    hra: n(e.hra),
    da: n(e.da),
    conveyance: n(e.conveyance),
    specialAllowance: n(e.specialAllowance),
    otherAllowance: n(e.otherAllowance),
    pfApplicable: e.pfApplicable,
  };
}

/** Approved unpaid leave days inside the month, per employee. */
async function lopByEmployee(employeeIds: number[], periodKey: string) {
  const { start, end } = monthBounds(periodKey);
  const leaves = await prisma.hrLeaveRequest.findMany({
    where: {
      employeeId: { in: employeeIds },
      status: "APPROVED",
      leaveType: "UNPAID",
      startDate: { lte: end },
      endDate: { gte: start },
    },
  });
  const map = new Map<number, number>();
  for (const l of leaves) {
    map.set(l.employeeId, (map.get(l.employeeId) ?? 0) + overlapDays(l.startDate, l.endDate, periodKey));
  }
  return map;
}

async function nextEmployeeCodes(schoolId: number, count: number) {
  const rows = await prisma.hrEmployee.findMany({
    where: { schoolId, employeeCode: { startsWith: "EMP-" } },
    select: { employeeCode: true },
  });
  let max = 0;
  for (const r of rows) {
    const v = Number(r.employeeCode!.slice(4));
    if (Number.isInteger(v) && v > max) max = v;
  }
  return Array.from({ length: count }, (_, i) => `EMP-${String(max + i + 1).padStart(4, "0")}`);
}

const money = z.coerce.number().min(0).max(10_000_000);
const employeeBody = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  designation: z.string().trim().min(1),
  employeeType: z.enum(["TEACHING", "NON_TEACHING"]).optional(),
  employeeCode: z.string().trim().optional().nullable(),
  joinDate: z.coerce.date().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "EXITED"]).optional(),
  basicPay: money.optional(),
  hra: money.optional(),
  da: money.optional(),
  conveyance: money.optional(),
  specialAllowance: money.optional(),
  otherAllowance: money.optional(),
  pfApplicable: z.boolean().optional(),
  uan: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  bankName: z.string().optional().nullable(),
  bankAccountNo: z.string().optional().nullable(),
  ifsc: z.string().optional().nullable(),
});

type EmployeeRow = Prisma.HrEmployeeGetPayload<{ include: { leaveRequests: true } }>;

export function presentEmployee(e: Omit<EmployeeRow, "leaveRequests"> & { leaveRequests?: EmployeeRow["leaveRequests"] }) {
  const s = structureOf(e);
  return {
    ...e,
    basicPay: s.basicPay,
    hra: s.hra,
    da: s.da,
    conveyance: s.conveyance,
    specialAllowance: s.specialAllowance,
    otherAllowance: s.otherAllowance,
    monthlyGross: monthlyGross(s),
    pendingLeave: e.leaveRequests?.filter((l) => l.status === "PENDING").length ?? 0,
  };
}

const itemInclude = {
  employee: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      employeeCode: true,
      employeeType: true,
      designation: true,
      department: true,
      uan: true,
      pan: true,
      bankName: true,
      bankAccountNo: true,
      ifsc: true,
      pfApplicable: true,
      joinDate: true,
    },
  },
} satisfies Prisma.PayrollItemInclude;

type ItemRow = Prisma.PayrollItemGetPayload<{ include: typeof itemInclude }>;

export function presentItem(i: ItemRow) {
  const keys = [
    "lopDays",
    "paidDays",
    "basic",
    "hra",
    "da",
    "conveyance",
    "specialAllowance",
    "otherAllowance",
    "bonus",
    "pfEmployee",
    "pfEmployer",
    "otherDeductions",
    "gross",
    "deductions",
    "net",
  ] as const;
  const out: Record<string, unknown> = { ...i };
  for (const k of keys) out[k] = n(i[k]);
  return out as Omit<ItemRow, (typeof keys)[number]> & Record<(typeof keys)[number], number>;
}

function totals(items: Array<{ gross: unknown; deductions: unknown; net: unknown; pfEmployee: unknown; pfEmployer: unknown }>) {
  const sum = (k: keyof (typeof items)[number]) => Math.round(items.reduce((a, i) => a + Number(i[k]), 0) * 100) / 100;
  return {
    employees: items.length,
    gross: sum("gross"),
    deductions: sum("deductions"),
    net: sum("net"),
    pfEmployee: sum("pfEmployee"),
    pfEmployer: sum("pfEmployer"),
  };
}

async function loadRun(id: number, user: Request["user"]) {
  const run = await prisma.payrollRun.findUnique({ where: { id } });
  if (!run) throw new AppError("Payroll run not found", 404);
  await assertSchoolAccess(user!, run.schoolId);
  return run;
}

/** Compute the items of a run from current salary structures and approved unpaid leave. */
export async function buildItems(
  schoolId: number,
  periodKey: string,
  keep: Map<number, { bonus: number; otherDeductions: number; remarks: string | null; lopOverride?: number }> = new Map(),
) {
  const { end } = monthBounds(periodKey);
  const employees = await prisma.hrEmployee.findMany({
    where: { schoolId, status: "ACTIVE", OR: [{ joinDate: null }, { joinDate: { lte: end } }] },
    orderBy: [{ employeeType: "asc" }, { lastName: "asc" }],
  });
  const payable = employees.filter((e) => monthlyGross(structureOf(e)) > 0);
  const pf = await pfSettingsFor(schoolId);
  const dim = daysInMonth(periodKey);
  const lop = await lopByEmployee(
    payable.map((e) => e.id),
    periodKey,
  );
  return {
    skipped: employees.length - payable.length,
    items: payable.map((e) => {
      const k = keep.get(e.id);
      const slip = computeSlip(
        structureOf(e),
        pf,
        { lopDays: k?.lopOverride ?? lop.get(e.id) ?? 0, bonus: k?.bonus ?? 0, otherDeductions: k?.otherDeductions ?? 0 },
        dim,
      );
      return { employeeId: e.id, remarks: k?.remarks ?? null, ...slip };
    }),
  };
}

class HrController {
  // ---------------------------------------------------------------- employees
  employees = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.hrEmployee.findMany({
      where: { schoolId },
      include: { leaveRequests: { orderBy: { startDate: "desc" } } },
      orderBy: [{ status: "asc" }, { firstName: "asc" }],
    });
    const [teachers, staff] = await Promise.all([
      prisma.teacher.count({ where: { schoolId } }),
      prisma.staff.count({ where: { schoolId } }),
    ]);
    const linked = new Set(data.map((e) => e.userId).filter(Boolean));
    const [unlinkedTeachers, unlinkedStaff] = await Promise.all([
      prisma.teacher.count({ where: { schoolId, userId: { notIn: [...linked] as number[] } } }),
      prisma.staff.count({ where: { schoolId, userId: { notIn: [...linked] as number[] } } }),
    ]);
    return sendSuccess(
      res,
      {
        employees: data.map(presentEmployee),
        directory: { teachers, staff, notSynced: unlinkedTeachers + unlinkedStaff },
      },
      "Employees",
    );
  };

  employee = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const e = await prisma.hrEmployee.findUnique({
      where: { id },
      include: { leaveRequests: { orderBy: { startDate: "desc" } } },
    });
    if (!e) throw new AppError("Employee not found", 404);
    await assertSchoolAccess(req.user!, e.schoolId);
    const slips = await prisma.payrollItem.findMany({
      where: { employeeId: id },
      include: { payrollRun: { select: { id: true, periodKey: true, status: true } } },
      orderBy: { payrollRun: { periodKey: "desc" } },
      take: 24,
    });
    return sendSuccess(
      res,
      {
        ...presentEmployee(e),
        payslips: slips.map((s) => ({
          id: s.id,
          periodKey: s.payrollRun.periodKey,
          status: s.payrollRun.status,
          gross: n(s.gross),
          net: n(s.net),
        })),
      },
      "Employee",
    );
  };

  createEmployee = async (req: Request, res: Response) => {
    const body = employeeBody.extend({ schoolId: z.number().int().positive() }).parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const employeeCode = body.employeeCode || (await nextEmployeeCodes(body.schoolId, 1))[0];
    const data = await prisma.hrEmployee.create({ data: { ...body, employeeCode } });
    return sendSuccess(res, presentEmployee(data), "Employee created", 201);
  };

  updateEmployee = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = employeeBody.partial().parse(req.body);
    const e = await prisma.hrEmployee.findUnique({ where: { id } });
    if (!e) throw new AppError("Employee not found", 404);
    await assertSchoolAccess(req.user!, e.schoolId);
    const data = await prisma.hrEmployee.update({ where: { id }, data: body });
    return sendSuccess(res, presentEmployee(data), "Employee updated");
  };

  /** Create (or link) an HR record for every teacher and staff login in the school. */
  sync = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const [teachers, staff, existing] = await Promise.all([
      prisma.teacher.findMany({ where: { schoolId } }),
      prisma.staff.findMany({ where: { schoolId } }),
      prisma.hrEmployee.findMany({ where: { schoolId }, select: { id: true, userId: true, email: true } }),
    ]);
    const linkedUsers = new Set(existing.map((e) => e.userId).filter((v): v is number => v != null));
    const byEmail = new Map(
      existing.filter((e) => !e.userId && e.email).map((e) => [e.email!.toLowerCase(), e.id] as const),
    );
    const people = [
      ...teachers.map((t) => ({ ...t, employeeType: "TEACHING" as const })),
      ...staff.map((s) => ({ ...s, employeeType: "NON_TEACHING" as const })),
    ].filter((p) => !linkedUsers.has(p.userId));

    let linked = 0;
    const toCreate: typeof people = [];
    for (const p of people) {
      const match = p.email ? byEmail.get(p.email.toLowerCase()) : undefined;
      if (match) {
        await prisma.hrEmployee.update({
          where: { id: match },
          data: { userId: p.userId, employeeType: p.employeeType },
        });
        byEmail.delete(p.email.toLowerCase());
        linked++;
      } else {
        toCreate.push(p);
      }
    }
    const codes = await nextEmployeeCodes(schoolId, toCreate.length);
    if (toCreate.length) {
      await prisma.hrEmployee.createMany({
        data: toCreate.map((p, i) => ({
          schoolId,
          userId: p.userId,
          employeeCode: codes[i],
          employeeType: p.employeeType,
          firstName: p.firstName,
          lastName: p.lastName,
          email: p.email,
          phone: p.phoneNumber,
          designation: p.designation || (p.employeeType === "TEACHING" ? "Teacher" : "Staff"),
          department: p.employeeType === "TEACHING" ? "Academics" : null,
          joinDate: p.createdAt,
        })),
        skipDuplicates: true,
      });
    }
    return sendSuccess(res, { created: toCreate.length, linked }, "Directory synced");
  };

  // -------------------------------------------------------------------- leave
  leaveList = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const status = String(req.query.status ?? "");
    const data = await prisma.hrLeaveRequest.findMany({
      where: { employee: { schoolId }, ...(status ? { status } : {}) },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, designation: true, employeeCode: true } },
      },
      orderBy: [{ status: "desc" }, { startDate: "desc" }],
      take: 300,
    });
    return sendSuccess(res, data, "Leave requests");
  };

  leave = async (req: Request, res: Response) => {
    const body = z
      .object({
        employeeId: z.number().int().positive(),
        startDate: z.coerce.date(),
        endDate: z.coerce.date(),
        leaveType: z.enum(LEAVE_TYPES).default("CASUAL"),
        reason: z.string().optional(),
        status: z.enum(["PENDING", "APPROVED"]).default("PENDING"),
      })
      .parse(req.body);
    if (body.endDate < body.startDate) throw new AppError("End date is before start date", 400);
    const emp = await prisma.hrEmployee.findUnique({ where: { id: body.employeeId } });
    if (!emp) throw new AppError("Employee not found", 404);
    await assertSchoolAccess(req.user!, emp.schoolId);
    const data = await prisma.hrLeaveRequest.create({ data: body });
    return sendSuccess(res, data, "Leave recorded", 201);
  };

  decideLeave = async (req: Request, res: Response) => {
    const body = z.object({ status: z.enum(["APPROVED", "REJECTED"]) }).parse(req.body);
    const id = Number(req.params.id);
    const leave = await prisma.hrLeaveRequest.findUnique({ where: { id }, include: { employee: true } });
    if (!leave) throw new AppError("Leave not found", 404);
    await assertSchoolAccess(req.user!, leave.employee.schoolId);
    if (leave.employee.userId && leave.employee.userId === req.user!.id) {
      throw new AppError("You cannot decide your own leave", 403);
    }
    const data = await prisma.hrLeaveRequest.update({ where: { id }, data: { status: body.status } });
    if (leave.status !== body.status) {
      const { schoolId, userId } = leave.employee;
      const approved = body.status === "APPROVED";
      if (userId) {
        await notifyUsers([userId], schoolId, "LEAVE_DECIDED", {
          title: approved ? "Your leave is approved" : "Your leave was not approved",
          body: `${plainDay(leave.startDate)} to ${plainDay(leave.endDate)}.`,
        });
      }
      await emitDomainEvent({
        eventType: approved ? "LeaveApproved" : "LeaveRejected",
        schoolId,
        actorId: req.user!.id,
        entityType: "HrLeaveRequest",
        entityId: id,
      });
      await writeAuditLog({
        action: approved ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
        entityType: "HrLeaveRequest",
        entityId: id,
        userId: req.user!.id,
        organizationId: req.user!.organizationId,
        metadata: { schoolId, employeeId: leave.employeeId, before: leave.status },
      });
    }
    return sendSuccess(res, data, "Leave updated");
  };

  // ------------------------------------------------------------------ payroll
  getSettings = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    return sendSuccess(res, await pfSettingsFor(schoolId), "Payroll settings");
  };

  putSettings = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        pfEnabled: z.boolean(),
        pfEmployeeRate: z.coerce.number().min(0).max(100),
        pfEmployerRate: z.coerce.number().min(0).max(100),
        pfWageCeiling: z.coerce.number().min(0).max(10_000_000),
        pfCapAtCeiling: z.boolean(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const { schoolId, ...rest } = body;
    await prisma.payrollSettings.upsert({ where: { schoolId }, create: { schoolId, ...rest }, update: rest });
    return sendSuccess(res, await pfSettingsFor(schoolId), "Payroll settings saved");
  };

  runs = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const runs = await prisma.payrollRun.findMany({
      where: { schoolId },
      include: {
        items: { select: { gross: true, deductions: true, net: true, pfEmployee: true, pfEmployer: true } },
      },
      orderBy: { periodKey: "desc" },
    });
    return sendSuccess(
      res,
      runs.map(({ items, ...r }) => ({ ...r, totals: totals(items) })),
      "Payroll runs",
    );
  };

  run = async (req: Request, res: Response) => {
    const run = await loadRun(Number(req.params.id), req.user);
    const items = await prisma.payrollItem.findMany({
      where: { payrollRunId: run.id },
      include: itemInclude,
      orderBy: { employee: { firstName: "asc" } },
    });
    return sendSuccess(res, { ...run, totals: totals(items), items: items.map(presentItem) }, "Payroll run");
  };

  generate = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        periodKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must look like 2026-04"),
        notes: z.string().optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const exists = await prisma.payrollRun.findUnique({
      where: { schoolId_periodKey: { schoolId: body.schoolId, periodKey: body.periodKey } },
    });
    if (exists) throw new AppError(`A payroll run for ${body.periodKey} already exists`, 409);
    const { items, skipped } = await buildItems(body.schoolId, body.periodKey);
    if (!items.length) {
      throw new AppError("No active employee has a salary structure yet. Set basic pay first.", 400);
    }
    const run = await prisma.payrollRun.create({
      data: {
        schoolId: body.schoolId,
        periodKey: body.periodKey,
        notes: body.notes,
        status: "DRAFT",
        items: { create: items },
      },
    });
    return sendSuccess(res, { id: run.id, employees: items.length, skipped }, "Payroll generated", 201);
  };

  /** Rebuild a draft from current structures and leave, keeping manual bonus/deductions/remarks. */
  recalculate = async (req: Request, res: Response) => {
    const run = await loadRun(Number(req.params.id), req.user);
    if (run.status !== "DRAFT") throw new AppError("Only a draft run can be recalculated", 409);
    const current = await prisma.payrollItem.findMany({ where: { payrollRunId: run.id } });
    const keep = new Map(
      current.map((i) => [
        i.employeeId,
        { bonus: n(i.bonus), otherDeductions: n(i.otherDeductions), remarks: i.remarks },
      ]),
    );
    const { items } = await buildItems(run.schoolId, run.periodKey, keep);
    // Update in place so payslip ids stay stable; add newcomers, drop those no longer payable.
    const existing = new Map(current.map((i) => [i.employeeId, i.id]));
    const wanted = new Set(items.map((i) => i.employeeId));
    await prisma.$transaction([
      ...items.map((i) => {
        const id = existing.get(i.employeeId);
        return id
          ? prisma.payrollItem.update({ where: { id }, data: i })
          : prisma.payrollItem.create({ data: { ...i, payrollRunId: run.id } });
      }),
      prisma.payrollItem.deleteMany({
        where: { payrollRunId: run.id, employeeId: { notIn: [...wanted] } },
      }),
    ]);
    return sendSuccess(res, { id: run.id, employees: items.length }, "Recalculated");
  };

  updateItem = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = z
      .object({
        lopDays: z.coerce.number().min(0).max(31).optional(),
        bonus: money.optional(),
        otherDeductions: money.optional(),
        remarks: z.string().max(500).optional().nullable(),
      })
      .parse(req.body);
    const item = await prisma.payrollItem.findUnique({
      where: { id },
      include: { payrollRun: true, employee: true },
    });
    if (!item) throw new AppError("Payslip not found", 404);
    await assertSchoolAccess(req.user!, item.payrollRun.schoolId);
    if (item.payrollRun.status !== "DRAFT") throw new AppError("This run is locked", 409);
    const pf = await pfSettingsFor(item.payrollRun.schoolId);
    const slip = computeSlip(
      structureOf(item.employee),
      pf,
      {
        lopDays: body.lopDays ?? n(item.lopDays),
        bonus: body.bonus ?? n(item.bonus),
        otherDeductions: body.otherDeductions ?? n(item.otherDeductions),
      },
      item.daysInMonth,
    );
    if (slip.net < 0) throw new AppError("Deductions cannot exceed gross pay", 400);
    const data = await prisma.payrollItem.update({
      where: { id },
      data: { ...slip, ...(body.remarks !== undefined ? { remarks: body.remarks } : {}) },
      include: itemInclude,
    });
    return sendSuccess(res, presentItem(data), "Payslip updated");
  };

  removeItem = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const item = await prisma.payrollItem.findUnique({ where: { id }, include: { payrollRun: true } });
    if (!item) throw new AppError("Payslip not found", 404);
    await assertSchoolAccess(req.user!, item.payrollRun.schoolId);
    if (item.payrollRun.status !== "DRAFT") throw new AppError("This run is locked", 409);
    await prisma.payrollItem.delete({ where: { id } });
    return sendSuccess(res, { id }, "Removed from run");
  };

  finalize = async (req: Request, res: Response) => {
    const run = await loadRun(Number(req.params.id), req.user);
    if (run.status !== "DRAFT") throw new AppError("Run is already finalised", 409);
    const count = await prisma.payrollItem.count({ where: { payrollRunId: run.id } });
    if (!count) throw new AppError("This run has no payslips", 400);
    const data = await prisma.payrollRun.update({
      where: { id: run.id },
      data: { status: "FINALIZED", finalizedAt: new Date() },
    });
    return sendSuccess(res, data, "Finalised");
  };

  markPaid = async (req: Request, res: Response) => {
    const run = await loadRun(Number(req.params.id), req.user);
    if (run.status !== "FINALIZED") throw new AppError("Finalise the run before marking it paid", 409);
    const data = await prisma.payrollRun.update({
      where: { id: run.id },
      data: { status: "PAID", paidAt: new Date() },
    });
    return sendSuccess(res, data, "Marked as paid");
  };

  deleteRun = async (req: Request, res: Response) => {
    const run = await loadRun(Number(req.params.id), req.user);
    if (run.status !== "DRAFT") throw new AppError("Only a draft run can be deleted", 409);
    await prisma.payrollRun.delete({ where: { id: run.id } });
    return sendSuccess(res, { id: run.id }, "Draft deleted");
  };

  payslip = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const item = await prisma.payrollItem.findUnique({
      where: { id },
      include: { ...itemInclude, payrollRun: { include: { school: true } } },
    });
    if (!item) throw new AppError("Payslip not found", 404);
    await assertSchoolAccess(req.user!, item.payrollRun.schoolId);
    return sendSuccess(res, presentPayslip(item), "Payslip");
  };
}

type PayslipRow = Prisma.PayrollItemGetPayload<{
  include: typeof itemInclude & { payrollRun: { include: { school: true } } };
}>;

export function presentPayslip(item: PayslipRow) {
  const { payrollRun, ...rest } = item;
  const s = payrollRun.school;
  return {
    ...presentItem(rest as ItemRow),
    run: {
      id: payrollRun.id,
      periodKey: payrollRun.periodKey,
      status: payrollRun.status,
      finalizedAt: payrollRun.finalizedAt,
      paidAt: payrollRun.paidAt,
    },
    school: { id: s.id, name: s.schoolName },
  };
}

export const payslipInclude = { ...itemInclude, payrollRun: { include: { school: true } } } satisfies Prisma.PayrollItemInclude;

const c = new HrController();

const hrRouter = Router();
const hr = [authenticate, requireModule("HR")] as const;
const hrRead = requirePermission("school.hr.read");
const hrManage = requirePermission("school.hr.manage");
hrRouter.get("/employees", ...hr, hrRead, asyncHandler(c.employees));
hrRouter.get("/employees/:id", ...hr, hrRead, asyncHandler(c.employee));
hrRouter.post("/employees", ...hr, hrManage, asyncHandler(c.createEmployee));
hrRouter.post("/employees/sync", ...hr, hrManage, asyncHandler(c.sync));
hrRouter.patch("/employees/:id", ...hr, hrManage, asyncHandler(c.updateEmployee));
hrRouter.get("/leave", ...hr, hrRead, asyncHandler(c.leaveList));
hrRouter.post("/leave", ...hr, hrManage, asyncHandler(c.leave));
hrRouter.patch("/leave/:id", ...hr, hrManage, asyncHandler(c.decideLeave));

const payrollRouter = Router();
const p = [authenticate, requireModule("PAYROLL")] as const;
const pRead = requirePermission("school.payroll.read");
const pManage = requirePermission("school.payroll.manage");
payrollRouter.get("/settings", ...p, pRead, asyncHandler(c.getSettings));
payrollRouter.put("/settings", ...p, pManage, asyncHandler(c.putSettings));
payrollRouter.get("/", ...p, pRead, asyncHandler(c.runs));
payrollRouter.post("/generate", ...p, pManage, asyncHandler(c.generate));
payrollRouter.get("/items/:id/payslip", ...p, pRead, asyncHandler(c.payslip));
payrollRouter.patch("/items/:id", ...p, pManage, asyncHandler(c.updateItem));
payrollRouter.delete("/items/:id", ...p, pManage, asyncHandler(c.removeItem));
payrollRouter.get("/:id", ...p, pRead, asyncHandler(c.run));
payrollRouter.post("/:id/recalculate", ...p, pManage, asyncHandler(c.recalculate));
payrollRouter.post("/:id/finalize", ...p, pManage, asyncHandler(c.finalize));
payrollRouter.post("/:id/pay", ...p, pManage, asyncHandler(c.markPaid));
payrollRouter.delete("/:id", ...p, pManage, asyncHandler(c.deleteRun));

export const hrRoutes = hrRouter;
export const payrollRoutes = payrollRouter;
