import { z } from "zod";
import type { Request } from "express";
import type { ClassFeeLine, FeeFrequency, FeeLineType, Prisma } from "../../generated/prisma";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { emitDomainEvent } from "../../common/events";
import { inr, notifyFamilies } from "../../common/notify";
import { applyDiscountsOf } from "./discounts";
import { lateFeesOf } from "./late-fees";
import {
  assertSchoolAccess,
  assertStaffActor,
  assertStudentReadable,
  resolveOwnStudentIds,
} from "../../common/schoolAccess";
import type { AuthUser } from "../../types/express";
import {
  SCOPES,
  assertEnrollmentInScope,
  assertInScope,
  hasWideAccess,
  inScope,
  resolveSectionScope,
  scopeClassIds,
  sectionWhere,
  type SectionScope,
} from "../../common/sectionScope";
import { isPortalActor } from "../../common/rbac";

/** Enrollment filter for fee queries: whole school, or a class teacher's sections. */
function feeEnrollmentWhere(scope: SectionScope, academicYearId: number) {
  return { academicYearId, ...sectionWhere(scope) };
}
import { SafeResend, saveOnce } from "../../common/idempotency";
import { feesRepository, type DbClient, type FeesRepository } from "./fees.repository";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheInvalidate,
  cacheKeys,
  invalidateSchoolDashboards,
} from "../../infrastructure/cache";

const modeEnum = z.enum(["CASH", "CHEQUE", "ONLINE", "CREDIT_CARD", "DEBIT_CARD"]);
const feeLineTypeEnum = z.enum(["TUITION", "ANNUAL", "EXAM", "OTHER"]);
const frequencyEnum = z.enum(["MONTHLY", "QUARTERLY", "ANNUAL"]);

const feeLineInputSchema = z.object({
  feeLineType: feeLineTypeEnum,
  label: z.string().min(1).optional().nullable(),
  amount: z.coerce.number().positive(),
  frequency: frequencyEnum,
  priority: z.number().int().optional(),
});

export const upsertClassStructureSchema = z.object({
  schoolId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  name: z.string().min(1).optional(),
  lines: z.array(feeLineInputSchema).min(1),
});

export const backfillSchema = z.object({
  schoolId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
});

export const paymentSchema = z.object({
  schoolId: z.number().int().positive(),
  studentEnrollmentId: z.number().int().positive(),
  amount: z.coerce.number().positive(),
  modeOfPayment: modeEnum.optional(),
  paidAt: z.coerce.date().optional(),
  notes: z.string().optional(),
  paidByName: z.string().min(1).max(120).optional().nullable(),
  referenceNo: z.string().min(1).max(120).optional().nullable(),
});

export const examPaymentSchema = paymentSchema;

export const feeSettingsPatchSchema = z.object({
  schoolId: z.number().int().positive(),
  receiptPrintFormat: z.enum(["THERMAL_80", "A4", "A4_HALF"]).optional(),
  receiptCopies: z.number().int().min(1).max(2).optional(),
});

function money(n: number | string | { toString(): string }): number {
  return Math.round(Number(n) * 100) / 100;
}

const PAYMENT_PARTS = {
  allocations: {
    include: {
      feeDue: {
        select: { periodKey: true, feeLineType: true, amountDue: true, amountPaid: true, status: true, classFeeLine: { select: { label: true } } },
      },
    },
  },
} satisfies Prisma.FeePaymentInclude;
type EnrollmentFull = NonNullable<Awaited<ReturnType<FeesRepository["findEnrollment"]>>>;

function paymentReply<Row extends { studentName: string; sectionName: string; totals: { outstanding: number } }>(
  enrollment: EnrollmentFull,
  payment: Prisma.FeePaymentGetPayload<{ include: typeof PAYMENT_PARTS }>,
  boardRow: Row,
) {
  return {
    payment,
    appliedAmount: money(money(payment.amount) - money(payment.unappliedAmount)),
    unappliedAmount: money(payment.unappliedAmount),
    allocations: payment.allocations.map((a) => ({
      feeDueId: a.feeDueId,
      amount: money(a.amount),
      periodKey: a.feeDue.periodKey,
      feeLineType: a.feeDue.feeLineType,
      label: formatAllocationLabel(a.feeDue.feeLineType, a.feeDue.periodKey, a.feeDue.classFeeLine?.label),
    })),
    studentName: boardRow.studentName,
    rollNumber: enrollment.rollNumber,
    className: enrollment.class.className,
    sectionName: boardRow.sectionName,
    ...schoolPrintMeta(enrollment.school),
    outstandingAfter: boardRow.totals.outstanding,
    boardRow,
  };
}

function dueStatus(amountDue: number, amountPaid: number, concession = 0) {
  const credited = amountPaid + concession;
  if (credited + 0.001 >= amountDue) return "PAID" as const;
  if (credited <= 0) return "PENDING" as const;
  return "PARTIALLY_PAID" as const;
}

function dueRemaining(amountDue: number, amountPaid: number, concession = 0) {
  return Math.max(0, money(amountDue - amountPaid - concession));
}

/** Human receipt line: "Lab · Jan 2027", "Tuition · Aug 2026", "Annual". */
export function formatFeePeriodLabel(periodKey: string): string | null {
  const ym = periodKey.match(/(\d{4}-\d{2})/);
  if (ym) {
    const [y, m] = ym[1].split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  const yq = periodKey.match(/(\d{4})-Q(\d)/);
  if (yq) return `Q${yq[2]} ${yq[1]}`;
  return null;
}

export function formatAllocationLabel(
  feeLineType: string,
  periodKey: string,
  lineLabel?: string | null,
): string {
  const name =
    feeLineType === "TUITION"
      ? "Tuition"
      : feeLineType === "ANNUAL"
        ? "Annual"
        : feeLineType === "EXAM"
          ? "Exam"
          : lineLabel?.trim() || "Other";
  const period = formatFeePeriodLabel(periodKey);
  return period ? `${name} · ${period}` : name;
}

function mapPaymentAllocationLabels<
  T extends {
    allocations: Array<{
      feeDue: {
        periodKey: string;
        feeLineType: string;
        classFeeLine?: { label: string | null } | null;
      };
    }>;
  },
>(payment: T) {
  return {
    ...payment,
    allocations: payment.allocations.map((a) => ({
      ...a,
      label: formatAllocationLabel(
        a.feeDue.feeLineType,
        a.feeDue.periodKey,
        a.feeDue.classFeeLine?.label,
      ),
    })),
  };
}

function defaultPriority(type: FeeLineType): number {
  switch (type) {
    case "OTHER":
      return 10;
    case "ANNUAL":
      return 20;
    case "TUITION":
      return 30;
    case "EXAM":
      return 90;
    default:
      return 100;
  }
}

function monthPeriodKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** First day of each calendar month from start through end (inclusive). */
export function monthsInRange(start: Date, end: Date): Date[] {
  const out: Date[] = [];
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth();
  while (y < endY || (y === endY && m <= endM)) {
    out.push(new Date(Date.UTC(y, m, 1)));
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return out.length ? out : [new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))];
}

/** Four quarters from academic year start. */
export function quartersFromStart(start: Date, end: Date): Array<{ key: string; dueDate: Date }> {
  const months = monthsInRange(start, end);
  const chunks: Array<{ key: string; dueDate: Date }> = [];
  for (let i = 0; i < months.length; i += 3) {
    const q = Math.floor(i / 3) + 1;
    const due = months[i];
    chunks.push({
      key: `${due.getUTCFullYear()}-Q${q}`,
      dueDate: due,
    });
  }
  // Cap at 4 quarters for a typical year plan
  return chunks.slice(0, 4);
}

export function buildDueSpecs(params: {
  schoolId: number;
  studentEnrollmentId: number;
  lines: ClassFeeLine[];
  startDate: Date;
  endDate: Date;
  /** When set, monthly/quarterly dues start from admission month (UTC). */
  admissionDate?: Date | null;
}): Array<{
  schoolId: number;
  studentEnrollmentId: number;
  classFeeLineId: number;
  feeLineType: FeeLineType;
  periodKey: string;
  dueDate: Date;
  amountDue: number;
}> {
  const specs: Array<{
    schoolId: number;
    studentEnrollmentId: number;
    classFeeLineId: number;
    feeLineType: FeeLineType;
    periodKey: string;
    dueDate: Date;
    amountDue: number;
  }> = [];

  const yearStart = new Date(
    Date.UTC(
      params.startDate.getUTCFullYear(),
      params.startDate.getUTCMonth(),
      params.startDate.getUTCDate(),
    ),
  );
  const yearEnd = new Date(
    Date.UTC(
      params.endDate.getUTCFullYear(),
      params.endDate.getUTCMonth(),
      params.endDate.getUTCDate(),
    ),
  );

  const admission = params.admissionDate
    ? new Date(
        Date.UTC(
          params.admissionDate.getUTCFullYear(),
          params.admissionDate.getUTCMonth(),
          1,
        ),
      )
    : null;

  for (const line of params.lines) {
    const amount = money(line.amount);
    if (amount <= 0) continue;

    const pushPeriod = (periodKey: string, dueDate: Date) => {
      specs.push({
        schoolId: params.schoolId,
        studentEnrollmentId: params.studentEnrollmentId,
        classFeeLineId: line.id,
        feeLineType: line.feeLineType,
        periodKey,
        dueDate,
        amountDue: amount,
      });
    };

    if (line.feeLineType === "EXAM") {
      pushPeriod("EXAM", yearStart);
      continue;
    }
    if (line.feeLineType === "ANNUAL") {
      pushPeriod("ANNUAL", yearStart);
      continue;
    }

    const freq = line.frequency as FeeFrequency;
    if (freq === "ANNUAL") {
      const key =
        line.feeLineType === "OTHER"
          ? `OTHER:${line.id}:ANNUAL`
          : line.feeLineType === "TUITION"
            ? "TUITION-ANNUAL"
            : "ANNUAL";
      pushPeriod(key, yearStart);
    } else if (freq === "MONTHLY") {
      for (const month of monthsInRange(yearStart, yearEnd)) {
        if (admission && month < admission) continue;
        const key =
          line.feeLineType === "OTHER"
            ? `OTHER:${line.id}:${monthPeriodKey(month)}`
            : monthPeriodKey(month);
        pushPeriod(key, month);
      }
    } else if (freq === "QUARTERLY") {
      for (const q of quartersFromStart(yearStart, yearEnd)) {
        // Include quarter if due date month is on/after admission month
        if (admission) {
          const qMonth = new Date(
            Date.UTC(q.dueDate.getUTCFullYear(), q.dueDate.getUTCMonth(), 1),
          );
          // Quarter covers 3 months from dueDate; keep if any part overlaps after admission
          const qEnd = new Date(Date.UTC(q.dueDate.getUTCFullYear(), q.dueDate.getUTCMonth() + 2, 1));
          if (qEnd < admission) continue;
          if (qMonth < admission && qEnd >= admission) {
            // still include a quarter that overlaps admission
          } else if (qMonth < admission) {
            continue;
          }
        }
        const key =
          line.feeLineType === "OTHER"
            ? `OTHER:${line.id}:${q.key}`
            : q.key;
        pushPeriod(key, q.dueDate);
      }
    }
  }

  return specs;
}

/** Map dues list into board row cells for one enrollment. */
export function mapDuesToBoardRow(
  dues: Array<{
    amountDue: unknown;
    amountPaid: unknown;
    concessionAmount?: unknown;
    status: string;
    feeLineType: FeeLineType;
    periodKey: string;
  }>,
  months: Array<{ periodKey: string; label: string }>,
) {
  type Cell = {
    amountDue: number;
    amountPaid: number;
    concessionAmount: number;
    status: string;
    remaining: number;
  };
  const emptyCell = (): Cell => ({
    amountDue: 0,
    amountPaid: 0,
    concessionAmount: 0,
    status: "NA",
    remaining: 0,
  });
  const settle = (cell: Cell) => {
    cell.remaining = dueRemaining(cell.amountDue, cell.amountPaid, cell.concessionAmount);
    cell.status = dueStatus(cell.amountDue, cell.amountPaid, cell.concessionAmount);
  };

  const tuitionMonthMap = new Map<string, Cell & { periodKey: string }>();
  for (const m of months) {
    tuitionMonthMap.set(m.periodKey, { periodKey: m.periodKey, ...emptyCell() });
  }

  let annual: Cell | null = null;
  let exam: Cell | null = null;
  const otherByKey = new Map<string, Cell & { periodKey: string; label: string }>();

  let totalDue = 0;
  let totalPaid = 0;
  let totalConcession = 0;

  for (const d of dues) {
    if (d.status === "CANCELLED") continue;
    const amountDue = money(d.amountDue as string | number);
    const amountPaid = money(d.amountPaid as string | number);
    const concessionAmount = money((d.concessionAmount as string | number | undefined) ?? 0);
    const remaining = dueRemaining(amountDue, amountPaid, concessionAmount);
    totalDue += amountDue;
    totalPaid += amountPaid;
    totalConcession += concessionAmount;

    const cell: Cell = {
      amountDue,
      amountPaid,
      concessionAmount,
      status: d.status,
      remaining,
    };

    if (d.feeLineType === "TUITION") {
      if (/^\d{4}-\d{2}$/.test(d.periodKey) && tuitionMonthMap.has(d.periodKey)) {
        const cur = tuitionMonthMap.get(d.periodKey)!;
        cur.amountDue += amountDue;
        cur.amountPaid += amountPaid;
        cur.concessionAmount += concessionAmount;
        settle(cur);
      } else if (d.periodKey.includes("-Q")) {
        const yq = d.periodKey.match(/^(\d{4})-Q(\d)$/);
        if (yq) {
          const qIndex = Number(yq[2]) - 1;
          const monthKeys = months.map((m) => m.periodKey);
          const startIdx = Math.min(qIndex * 3, Math.max(0, monthKeys.length - 1));
          const key = monthKeys[startIdx];
          if (key && tuitionMonthMap.has(key)) {
            const cur = tuitionMonthMap.get(key)!;
            cur.amountDue += amountDue;
            cur.amountPaid += amountPaid;
            cur.concessionAmount += concessionAmount;
            settle(cur);
          }
        }
      }
    } else if (d.feeLineType === "ANNUAL") {
      if (!annual) annual = { ...cell };
      else {
        annual.amountDue += amountDue;
        annual.amountPaid += amountPaid;
        annual.concessionAmount += concessionAmount;
        settle(annual);
      }
    } else if (d.feeLineType === "EXAM") {
      if (!exam) exam = { ...cell };
      else {
        exam.amountDue += amountDue;
        exam.amountPaid += amountPaid;
        exam.concessionAmount += concessionAmount;
        settle(exam);
      }
    } else if (d.feeLineType === "OTHER") {
      const key = d.periodKey;
      const existing = otherByKey.get(key);
      if (!existing) {
        otherByKey.set(key, {
          periodKey: key,
          label: key.startsWith("OTHER:") ? "Other" : key,
          ...cell,
        });
      } else {
        existing.amountDue += amountDue;
        existing.amountPaid += amountPaid;
        existing.concessionAmount += concessionAmount;
        settle(existing);
      }
    }
  }

  const otherList = Array.from(otherByKey.values());
  const otherSummary = otherList.reduce(
    (acc, o) => {
      acc.amountDue += o.amountDue;
      acc.amountPaid += o.amountPaid;
      acc.concessionAmount += o.concessionAmount;
      return acc;
    },
    { ...emptyCell() },
  );
  if (otherList.length) settle(otherSummary);

  return {
    months: months.map((m) => tuitionMonthMap.get(m.periodKey)!),
    annual,
    exam,
    other: otherList,
    otherSummary: otherList.length ? otherSummary : null,
    totals: {
      due: money(totalDue),
      paid: money(totalPaid),
      concession: money(totalConcession),
      outstanding: dueRemaining(totalDue, totalPaid, totalConcession),
    },
  };
}

function schoolPrintMeta(school: {
  schoolName: string;
  schoolAddress?: string | null;
  schoolCity?: string | null;
  schoolState?: string | null;
  schoolZipCode?: string | null;
  schoolPhoneNumber?: string | null;
  schoolEmail?: string | null;
  schoolLogo?: string | null;
  gstin?: string | null;
  receiptPrintFormat?: "THERMAL_80" | "A4" | "A4_HALF";
  receiptCopies?: number;
}) {
  const address = [
    school.schoolAddress,
    school.schoolCity,
    school.schoolState,
    school.schoolZipCode,
  ]
    .filter((p) => p && String(p).trim())
    .join(", ");
  return {
    schoolName: school.schoolName,
    schoolAddress: address || null,
    schoolPhone: school.schoolPhoneNumber ?? null,
    schoolEmail: school.schoolEmail ?? null,
    schoolLogo: school.schoolLogo ?? null,
    gstin: school.gstin ?? null,
    receiptPrintFormat: school.receiptPrintFormat ?? "THERMAL_80",
    receiptCopies: school.receiptCopies ?? 1,
  };
}

/** The browser and the webhook both report a payment; the second one stops here. */
class AlreadyBooked extends Error {}

export class FeesService {
  constructor(private readonly repository = feesRepository) {}

  // ─── Class fee structure ───────────────────────────────────────────

  async listClassStructures(user: AuthUser, schoolId: number, academicYearId: number) {
    await assertSchoolAccess(user, schoolId);
    const scope = await resolveSectionScope(user, schoolId, SCOPES.feesRead, academicYearId);
    const allowed = scopeClassIds(scope);
    const list = await cacheGetOrSet(
      cacheKeys.feeStructures(schoolId, academicYearId),
      CACHE_TTL.feeStructures,
      async () => {
        const year = await this.repository.findYear(schoolId, academicYearId);
        if (!year) throw new AppError("Academic year not found", 404);

        const [classes, structures] = await Promise.all([
          this.repository.listClasses(schoolId),
          this.repository.listStructuresForYear(schoolId, academicYearId),
        ]);

        const byClass = new Map(structures.map((s) => [s.classId, s]));
        return classes.map((c) => ({
          classId: c.id,
          className: c.className,
          classCode: c.classCode,
          structure: byClass.get(c.id) ?? null,
        }));
      },
    );
    return allowed ? list.filter((c) => allowed.includes(c.classId)) : list;
  }

  async getClassStructure(
    user: AuthUser,
    schoolId: number,
    academicYearId: number,
    classId: number,
  ) {
    await assertSchoolAccess(user, schoolId);
    const year = await this.repository.findYear(schoolId, academicYearId);
    if (!year) throw new AppError("Academic year not found", 404);
    const cls = await this.repository.findClass(schoolId, classId);
    if (!cls) throw new AppError("Class not found", 404);

    const structure = await this.repository.findStructure({
      schoolId,
      academicYearId,
      classId,
    });
    return {
      class: { id: cls.id, className: cls.className, classCode: cls.classCode },
      academicYear: {
        id: year.id,
        academicYear: year.academicYear,
        startDate: year.startDate,
        endDate: year.endDate,
      },
      structure,
    };
  }

  async upsertClassStructure(user: AuthUser, input: unknown) {
    const body = upsertClassStructureSchema.parse(input);
    await assertSchoolAccess(user, body.schoolId);

    const year = await this.repository.findYear(body.schoolId, body.academicYearId);
    if (!year) throw new AppError("Academic year not found", 404);
    const cls = await this.repository.findClass(body.schoolId, body.classId);
    if (!cls) throw new AppError("Class not found", 404);

    // Normalize lines: unique tuition/annual/exam; multiple OTHER allowed
    const lines = body.lines.map((l) => ({
      feeLineType: l.feeLineType,
      label: l.feeLineType === "OTHER" ? l.label ?? "Other" : l.label ?? null,
      amount: l.amount,
      frequency:
        l.feeLineType === "ANNUAL" || l.feeLineType === "EXAM"
          ? ("ANNUAL" as FeeFrequency)
          : l.frequency,
      priority: l.priority ?? defaultPriority(l.feeLineType),
    }));

    const structure = await this.repository.upsertStructure({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
      classId: body.classId,
      name: body.name ?? `${cls.className} fees`,
      lines,
    });

    await cacheInvalidate(cacheKeys.feeStructures(body.schoolId, body.academicYearId));
    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
    });
    return structure;
  }

  // ─── Assignment + due generation ──────────────────────────────────

  /**
   * Assign active class fee structure (if any) and generate missing dues.
   * Safe to call after admit / enroll / promote.
   */
  async assignFeesForEnrollment(enrollmentId: number, client?: DbClient) {
    const db = client ?? prisma;
    const enrollment = await db.studentEnrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        academicYear: true,
      },
    });
    if (!enrollment) return null;

    const structure = await db.classFeeStructure.findFirst({
      where: {
        schoolId: enrollment.schoolId,
        academicYearId: enrollment.academicYearId,
        classId: enrollment.classId,
        isActive: true,
      },
      include: { lines: true },
    });
    if (!structure || !structure.lines.length) return null;

    await this.repository.createAssignment(db, {
      schoolId: enrollment.schoolId,
      studentEnrollmentId: enrollment.id,
      classFeeStructureId: structure.id,
    });

    const specs = buildDueSpecs({
      schoolId: enrollment.schoolId,
      studentEnrollmentId: enrollment.id,
      lines: structure.lines,
      startDate: enrollment.academicYear.startDate,
      endDate: enrollment.academicYear.endDate,
      admissionDate: enrollment.admissionDate,
    });
    await this.repository.createDuesMissing(db, specs);
    // Inside someone else's transaction the caller applies discounts after it commits.
    if (!client) await applyDiscountsOf(enrollment.id);

    return { structureId: structure.id, duesGenerated: specs.length };
  }

  /** Skip expensive due generation when the student already has a fee assignment and dues. */
  private async ensureDuesForPayment(enrollmentId: number) {
    const [assignment, dueCount] = await Promise.all([
      this.repository.hasAssignment(enrollmentId),
      this.repository.countDues(enrollmentId),
    ]);
    if (assignment && dueCount > 0) return;
    await this.assignFeesForEnrollment(enrollmentId);
  }

  async backfillAssignments(user: AuthUser, input: unknown) {
    const body = backfillSchema.parse(input);
    await assertSchoolAccess(user, body.schoolId);

    const structure = await this.repository.findStructure({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
      classId: body.classId,
    });
    if (!structure) throw new AppError("No fee structure for this class/session", 404);

    const enrollments = await prisma.studentEnrollment.findMany({
      where: {
        schoolId: body.schoolId,
        academicYearId: body.academicYearId,
        classId: body.classId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    let assigned = 0;
    for (const e of enrollments) {
      const result = await this.assignFeesForEnrollment(e.id);
      if (result) assigned += 1;
    }

    await cacheInvalidate(cacheKeys.feeStructures(body.schoolId, body.academicYearId));
    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
    });
    return { totalActive: enrollments.length, assigned, structureId: structure.id };
  }

  // ─── Payment board ─────────────────────────────────────────────────

  async paymentBoard(
    user: AuthUser,
    schoolId: number,
    academicYearId: number,
    classId: number,
    q?: string,
    sectionId?: number,
  ) {
    assertStaffActor(user);
    await assertSchoolAccess(user, schoolId);
    const year = await this.repository.findYear(schoolId, academicYearId);
    if (!year) throw new AppError("Academic year not found", 404);
    const cls = await this.repository.findClass(schoolId, classId);
    if (!cls) throw new AppError("Class not found", 404);
    // Class teacher: only their own section(s) of this class, read-only.
    const scope = await resolveSectionScope(user, schoolId, SCOPES.feesRead, academicYearId);
    assertInScope(scope, classId, sectionId && sectionId > 0 ? sectionId : null, academicYearId);

    const months = monthsInRange(year.startDate, year.endDate).map((d) => ({
      periodKey: monthPeriodKey(d),
      label: d.toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }),
    }));

    const [allSections, allEnrollments] = await Promise.all([
      this.repository.listSectionsForClass(classId),
      this.repository.listActiveEnrollments({
        schoolId,
        academicYearId,
        classId,
        sectionId: sectionId && sectionId > 0 ? sectionId : undefined,
      }),
    ]);

    const sections = scope.all
      ? allSections
      : allSections.filter((sec) => inScope(scope, classId, sec.id, academicYearId));
    const enrollments = scope.all
      ? allEnrollments
      : allEnrollments.filter((e) => sections.some((sec) => sec.id === e.sectionId));

    const query = (q ?? "").trim().toLowerCase();
    const filtered = query
      ? enrollments.filter((e) => {
          const name = `${e.student.firstName} ${e.student.lastName}`.toLowerCase();
          return (
            name.includes(query) ||
            e.rollNumber.toLowerCase().includes(query) ||
            e.student.email.toLowerCase().includes(query)
          );
        })
      : enrollments;

    const lateFees = await lateFeesOf(filtered.map((e) => e.id));
    const rows = filtered.map((e) => {
      const mapped = mapDuesToBoardRow(e.feeDues, months);
      return {
        lateFee: lateFees.get(e.id) ?? 0,
        enrollmentId: e.id,
        studentId: e.student.id,
        studentName: `${e.student.firstName} ${e.student.lastName}`,
        rollNumber: e.rollNumber,
        sectionId: e.section?.id ?? e.sectionId,
        sectionName: e.section?.sectionName ?? "",
        hasAssignment: e.studentFeeAssignments.length > 0,
        ...mapped,
      };
    });

    return {
      class: { id: cls.id, className: cls.className, classCode: cls.classCode },
      academicYear: {
        id: year.id,
        academicYear: year.academicYear,
        startDate: year.startDate,
        endDate: year.endDate,
      },
      sections,
      months,
      students: rows,
    };
  }

  // ─── Payments ──────────────────────────────────────────────────────
  // Auto-pay order: year-level (Annual, then one-time Other), then each month
  // oldest-first (that month's Other then Tuition). Exam is never auto-allocated.

  async recordPayment(user: AuthUser, input: unknown, examOnly = false, req?: Request) {
    const body = examOnly
      ? examPaymentSchema.parse(input)
      : paymentSchema.parse(input);
    await assertSchoolAccess(user, body.schoolId);
    // A payment that waited on a device says when the money was taken; a wrong clock must not book it in the future.
    if (body.paidAt && body.paidAt.getTime() > Date.now()) body.paidAt = new Date();
    // The time is only known on a late try, so it is not part of "the same payment".
    const safe = req ? SafeResend.from(req, "FEE_PAYMENT", { ...body, paidAt: undefined, examOnly }) : null;
    const { value } = await saveOnce(
      safe,
      () => this.postPayment(body, examOnly, { collectedByUserId: user.id, actorId: user.id, safe }),
      (id) => this.paymentAgain(id),
    );
    return value;
  }

  /** The reply for a payment that an earlier try already booked. Nothing is booked or sent again. */
  private async paymentAgain(paymentId: number): ReturnType<FeesService["postPayment"]> {
    const payment = await prisma.feePayment.findUniqueOrThrow({ where: { id: paymentId }, include: PAYMENT_PARTS });
    const enrollment = await this.repository.findEnrollment(payment.studentEnrollmentId);
    if (!enrollment) throw new AppError("Enrollment not found", 404);
    const boardRow = await this.boardRowOf(enrollment);
    return paymentReply(enrollment, payment, boardRow);
  }

  /** What is still open, split the way payments are: exam fees are never paid with the rest. */
  async openAmounts(enrollmentId: number) {
    await this.ensureDuesForPayment(enrollmentId);
    const dues = await this.repository.listDuesForEnrollment(enrollmentId);
    let fees = 0;
    let exam = 0;
    for (const d of dues) {
      if (d.status === "CANCELLED") continue;
      const open = dueRemaining(money(d.amountDue), money(d.amountPaid), money(d.concessionAmount));
      if (d.feeLineType === "EXAM") exam += open;
      else fees += open;
    }
    return { fees: money(fees), exam: money(exam) };
  }

  /** Books money Razorpay has confirmed. Returns null when it was already booked. */
  async postOnlinePayment(p: {
    onlinePaymentId: number;
    providerPaymentId: string;
    schoolId: number;
    studentEnrollmentId: number;
    amount: number;
    examOnly: boolean;
    payerUserId: number | null;
  }) {
    const who = { where: { userId: p.payerUserId ?? -1, schoolId: p.schoolId }, select: { firstName: true, lastName: true } };
    const payer = (await prisma.parent.findFirst(who)) ?? (await prisma.student.findFirst(who));
    try {
      const done = await this.postPayment(
        {
          schoolId: p.schoolId,
          studentEnrollmentId: p.studentEnrollmentId,
          amount: p.amount,
          modeOfPayment: "ONLINE",
          referenceNo: p.providerPaymentId,
          paidByName: payer ? `${payer.firstName} ${payer.lastName}`.trim() || null : null,
          notes: "Paid online",
        },
        p.examOnly,
        { collectedByUserId: null, actorId: p.payerUserId, online: { id: p.onlinePaymentId, providerPaymentId: p.providerPaymentId } },
      );
      return { receiptNumber: done.payment.receiptNumber, amount: done.payment.amount };
    } catch (error) {
      if (error instanceof AlreadyBooked) return null;
      throw error;
    }
  }

  private async postPayment(
    body: z.infer<typeof paymentSchema>,
    examOnly: boolean,
    by: { collectedByUserId: number | null; actorId: number | null; online?: { id: number; providerPaymentId: string }; safe?: SafeResend | null },
  ) {
    const enrollment = await this.repository.findEnrollment(body.studentEnrollmentId);
    if (!enrollment || enrollment.schoolId !== body.schoolId) {
      throw new AppError("Enrollment not found", 404);
    }

    await this.ensureDuesForPayment(enrollment.id);

    let remaining = money(body.amount);
    if (remaining <= 0) throw new AppError("Amount must be positive", 400);

    const paidAt = body.paidAt ?? new Date();
    const allocations: Array<{
      feeDueId: number;
      amount: number;
      periodKey: string;
      feeLineType: FeeLineType;
      label: string;
    }> = [];

    const result = await prisma.$transaction(async (tx) => {
      await by.safe?.claim(tx);
      if (by.online) {
        const claimed = await tx.onlineFeePayment.updateMany({
          where: { id: by.online.id, status: "CREATED" },
          data: { status: "PAID", providerPaymentId: by.online.providerPaymentId },
        });
        if (!claimed.count) throw new AlreadyBooked();
      }
      await tx.$queryRaw`
        SELECT id FROM "FeeDue"
        WHERE "studentEnrollmentId" = ${enrollment.id}
          AND status IN ('PENDING', 'PARTIALLY_PAID')
        FOR UPDATE
      `;

      const openDues = await this.repository.listOpenDuesForWaterfall(
        enrollment.id,
        examOnly,
        tx,
      );
      const ordered = examOnly
        ? openDues
        : this.repository.sortForWaterfall(openDues);

      remaining = money(body.amount);
      allocations.length = 0;

      for (const due of ordered) {
        if (remaining <= 0) break;
        const amountDue = money(due.amountDue);
        const amountPaid = money(due.amountPaid);
        const concession = money(due.concessionAmount);
        const open = dueRemaining(amountDue, amountPaid, concession);
        if (open <= 0) continue;

        const apply = money(Math.min(remaining, open));
        const newPaid = money(amountPaid + apply);
        const status = dueStatus(amountDue, newPaid, concession);

        await tx.feeDue.update({
          where: { id: due.id },
          data: { amountPaid: newPaid, status },
        });
        allocations.push({
          feeDueId: due.id,
          amount: apply,
          periodKey: due.periodKey,
          feeLineType: due.feeLineType,
          label: formatAllocationLabel(
            due.feeLineType,
            due.periodKey,
            due.classFeeLine?.label,
          ),
        });
        remaining = money(remaining - apply);
      }

      const receiptNumber = await this.repository.nextReceiptNumber(
        tx,
        body.schoolId,
        paidAt,
      );

      const payment = await tx.feePayment.create({
        data: {
          schoolId: body.schoolId,
          studentEnrollmentId: enrollment.id,
          amount: money(body.amount),
          unappliedAmount: remaining,
          modeOfPayment: body.modeOfPayment ?? "CASH",
          paidAt,
          notes: body.notes,
          examOnly,
          receiptNumber,
          paidByName: body.paidByName ?? null,
          referenceNo: body.referenceNo ?? null,
          collectedByUserId: by.collectedByUserId,
          allocations: {
            create: allocations.map((a) => ({
              feeDueId: a.feeDueId,
              amount: a.amount,
            })),
          },
        },
        include: PAYMENT_PARTS,
      });
      if (by.online) await tx.onlineFeePayment.update({ where: { id: by.online.id }, data: { feePaymentId: payment.id } });
      await by.safe?.finish(tx, payment.id);
      return payment;
    });

    const boardRow = await this.boardRowOf(enrollment);

    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: enrollment.academicYearId,
      organizationId: enrollment.school.organizationId,
    });
    const outstanding = boardRow.totals.outstanding;
    await notifyFamilies([enrollment.student.id], body.schoolId, "PAYMENT_RECEIVED", (name) => ({
      title: `${inr(money(body.amount))} fee payment received for ${name}`,
      body: `Receipt ${result.receiptNumber}. ${outstanding > 0 ? `Still to pay this year: ${inr(outstanding)}.` : "Nothing left to pay this year."}`,
    }));
    await emitDomainEvent({
      eventType: "PaymentReceived",
      organizationId: enrollment.school.organizationId,
      schoolId: body.schoolId,
      academicYearId: enrollment.academicYearId,
      actorId: by.actorId ?? undefined,
      entityType: "FeePayment",
      entityId: result.id,
    });
    await writeAuditLog({
      action: "FEE_PAYMENT_RECORDED",
      entityType: "FeePayment",
      entityId: result.id,
      userId: by.actorId ?? undefined,
      organizationId: enrollment.school.organizationId,
      metadata: {
        schoolId: body.schoolId,
        studentEnrollmentId: enrollment.id,
        amount: money(body.amount),
        mode: result.modeOfPayment,
        receiptNumber: result.receiptNumber,
      },
    });

    return paymentReply(enrollment, result, boardRow);
  }

  /** The student's line on the fee board as it stands now. */
  private async boardRowOf(enrollment: EnrollmentFull) {
    const year = enrollment.academicYear;
    const months = monthsInRange(year.startDate, year.endDate).map((d) => ({
      periodKey: monthPeriodKey(d),
      label: d.toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }),
    }));
    const duesAfter = await this.repository.listDuesForEnrollment(enrollment.id);
    const mapped = mapDuesToBoardRow(duesAfter, months);
    return {
      enrollmentId: enrollment.id,
      studentId: enrollment.student.id,
      studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
      rollNumber: enrollment.rollNumber,
      sectionId: enrollment.section?.id ?? enrollment.sectionId,
      sectionName: enrollment.section?.sectionName ?? "",
      hasAssignment: true,
      ...mapped,
    };
  }

  async paymentHistory(user: AuthUser, schoolId: number, enrollmentId: number) {
    await assertSchoolAccess(user, schoolId);
    const enrollment = await this.repository.findEnrollment(enrollmentId);
    if (!enrollment || enrollment.schoolId !== schoolId) {
      throw new AppError("Enrollment not found", 404);
    }
    // Parent/student may only see own enrollments
    await this.assertEnrollmentReadable(user, enrollment);
    const rows = await this.repository.listPayments(enrollmentId);
    return rows.map(mapPaymentAllocationLabels);
  }

  async getReceipt(user: AuthUser, schoolId: number, paymentId: number) {
    await assertSchoolAccess(user, schoolId);
    const payment = await this.repository.findPayment(paymentId);
    if (!payment || payment.schoolId !== schoolId) {
      throw new AppError("Payment not found", 404);
    }
    await this.assertEnrollmentReadable(user, payment.studentEnrollment);

    const duesAfter = await this.repository.listDuesForEnrollment(
      payment.studentEnrollmentId,
    );
    let outstandingAfter = 0;
    for (const d of duesAfter) {
      outstandingAfter += Math.max(0, money(d.amountDue) - money(d.amountPaid));
    }

    const se = payment.studentEnrollment;
    const print = schoolPrintMeta(se.school);
    return {
      payment,
      allocations: payment.allocations.map((a) => ({
        feeDueId: a.feeDueId,
        amount: money(a.amount),
        periodKey: a.feeDue.periodKey,
        feeLineType: a.feeDue.feeLineType,
        label: formatAllocationLabel(
          a.feeDue.feeLineType,
          a.feeDue.periodKey,
          a.feeDue.classFeeLine?.label,
        ),
      })),
      appliedAmount: money(payment.amount) - money(payment.unappliedAmount),
      unappliedAmount: money(payment.unappliedAmount),
      studentName: `${se.student.firstName} ${se.student.lastName}`,
      rollNumber: se.rollNumber,
      className: se.class.className,
      sectionName: se.section?.sectionName ?? "",
      ...print,
      outstandingAfter: money(outstandingAfter),
    };
  }

  async getSettings(user: AuthUser, schoolId: number) {
    await assertSchoolAccess(user, schoolId);
    return cacheGetOrSet(cacheKeys.feeSettings(schoolId), CACHE_TTL.lookup, async () => {
      const school = await this.repository.getReceiptSettings(schoolId);
      if (!school) throw new AppError("School not found", 404);
      return schoolPrintMeta(school);
    });
  }

  async updateSettings(user: AuthUser, input: unknown) {
    const body = feeSettingsPatchSchema.parse(input);
    if (!body.receiptPrintFormat && body.receiptCopies == null) {
      throw new AppError("No settings to update", 400);
    }
    await assertSchoolAccess(user, body.schoolId);
    const updated = await this.repository.updateReceiptSettings(body.schoolId, {
      receiptPrintFormat: body.receiptPrintFormat,
      receiptCopies: body.receiptCopies,
    });
    const school = await this.repository.getReceiptSettings(body.schoolId);
    if (!school) throw new AppError("School not found", 404);
    await cacheInvalidate(cacheKeys.feeSettings(body.schoolId));
    return { ...schoolPrintMeta(school), ...updated };
  }

  /** Student/parent read-only fee view for academic year. */
  async myFees(user: AuthUser, schoolId: number, academicYearId: number) {
    await assertSchoolAccess(user, schoolId);
    const year = await this.repository.findYear(schoolId, academicYearId);
    if (!year) throw new AppError("Academic year not found", 404);

    const months = monthsInRange(year.startDate, year.endDate).map((d) => ({
      periodKey: monthPeriodKey(d),
      label: d.toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }),
    }));

    const enrollments = await this.resolveMyEnrollments(user, schoolId, academicYearId);

    const students = [];
    const lateFees = await lateFeesOf(enrollments.map((e) => e.id));
    for (const e of enrollments) {
      const dues = await this.repository.listDuesForEnrollment(e.id);
      const mapped = mapDuesToBoardRow(dues, months);
      const history = (await this.repository.listPayments(e.id)).map(
        mapPaymentAllocationLabels,
      );
      students.push({
        enrollmentId: e.id,
        studentId: e.studentId,
        studentName: `${e.student.firstName} ${e.student.lastName}`,
        rollNumber: e.rollNumber,
        className: e.class.className,
        sectionName: e.section?.sectionName ?? "",
        hasAssignment: true,
        lateFee: lateFees.get(e.id) ?? 0,
        history,
        ...mapped,
      });
    }

    return {
      academicYear: {
        id: year.id,
        academicYear: year.academicYear,
        startDate: year.startDate,
        endDate: year.endDate,
      },
      months,
      students,
      earlier: await this.myEarlierFees(user, schoolId, year.startDate),
    };
  }

  /** Fees left over from years before this one, so moving up a class does not hide them. */
  private async myEarlierFees(user: AuthUser, schoolId: number, before: Date) {
    const rows = await prisma.studentEnrollment.findMany({
      where: {
        schoolId,
        studentId: { in: (await resolveOwnStudentIds(user, schoolId)) ?? [] },
        academicYear: { startDate: { lt: before } },
        feeDues: { some: { status: { in: ["PENDING", "PARTIALLY_PAID"] } } },
      },
      select: {
        id: true,
        academicYear: { select: { academicYear: true } },
        student: { select: { firstName: true, lastName: true } },
        feeDues: { where: { status: { in: ["PENDING", "PARTIALLY_PAID"] } }, select: { amountDue: true, amountPaid: true, concessionAmount: true } },
      },
      orderBy: { academicYear: { startDate: "desc" } },
    });
    return rows
      .map((e) => ({
        enrollmentId: e.id,
        studentName: `${e.student.firstName} ${e.student.lastName}`,
        year: e.academicYear.academicYear,
        outstanding: money(e.feeDues.reduce((t, d) => t + dueRemaining(money(d.amountDue), money(d.amountPaid), money(d.concessionAmount)), 0)),
      }))
      .filter((e) => e.outstanding > 0);
  }

  private async resolveMyEnrollments(
    user: AuthUser,
    schoolId: number,
    academicYearId: number,
  ) {
    if (user.isSuperAdmin) {
      throw new AppError("Use admin fee board for super admin", 400);
    }

    const student = await prisma.student.findFirst({
      where: { userId: user.id, schoolId },
    });
    if (student) {
      const e = await prisma.studentEnrollment.findFirst({
        where: {
          studentId: student.id,
          schoolId,
          academicYearId,
          status: { in: ["ACTIVE", "PROMOTED", "GRADUATED"] },
        },
        include: {
          student: true,
          class: true,
          section: true,
        },
      });
      return e ? [e] : [];
    }

    const parent = await prisma.parent.findFirst({
      where: { userId: user.id, schoolId },
      include: {
        parentStudents: {
          include: {
            student: true,
          },
        },
      },
    });
    if (parent) {
      const studentIds = parent.parentStudents.map((ps) => ps.studentId);
      if (!studentIds.length) return [];
      return prisma.studentEnrollment.findMany({
        where: {
          schoolId,
          academicYearId,
          studentId: { in: studentIds },
          status: { in: ["ACTIVE", "PROMOTED", "GRADUATED"] },
        },
        include: {
          student: true,
          class: true,
          section: true,
        },
        orderBy: { rollNumber: "asc" },
      });
    }

    // Staff with manage can view nothing via /me — forbidden rather than empty confuse
    throw new AppError("No student or parent profile for fee view", 403);
  }

  /**
   * Delegates to the shared rule so fee access matches every other module: an account
   * with a student or parent profile in this school is confined to its own rows, and
   * only a pure staff account falls through to the permission check.
   */
  private async assertEnrollmentReadable(
    user: AuthUser,
    enrollment: {
      id: number;
      schoolId: number;
      studentId: number;
    },
  ) {
    if (!isPortalActor(user) && !hasWideAccess(user, SCOPES.feesRead)) {
      const scope = await resolveSectionScope(user, enrollment.schoolId, SCOPES.feesRead);
      await assertEnrollmentInScope(scope, enrollment.id, enrollment.schoolId);
      return;
    }
    await assertStudentReadable(user, enrollment.schoolId, enrollment.studentId, [
      ...SCOPES.feesRead.wide,
    ]);
  }

  // ─── Legacy category / invoice APIs ────────────────────────────────

  async listCategories(user: AuthUser, schoolId: number) {
    await assertSchoolAccess(user, schoolId);
    return this.repository.listCategories(schoolId);
  }

  async createCategory(user: AuthUser, body: {
    schoolId: number;
    categoryName: string;
    categoryCode: string;
    categoryDescription?: string;
  }) {
    await assertSchoolAccess(user, body.schoolId);
    return this.repository.createCategory({
      ...body,
      categoryCode: body.categoryCode.toUpperCase(),
    });
  }

  async createLegacyStructure(user: AuthUser, body: {
    schoolId: number;
    feeCategoryId: number;
    structureName: string;
    structureCode: string;
    structureDescription?: string;
    amount: number;
  }) {
    await assertSchoolAccess(user, body.schoolId);
    return this.repository.createLegacyStructure({
      ...body,
      structureCode: body.structureCode.toUpperCase(),
    });
  }

  async listInvoices(user: AuthUser, schoolId: number) {
    await assertSchoolAccess(user, schoolId);
    return this.repository.listInvoices(schoolId);
  }

  async createInvoice(user: AuthUser, body: {
    schoolId: number;
    studentEnrollmentId: number;
    feeStructureId: number;
    invoiceNumber: string;
    invoiceDate?: Date;
    invoiceAmount?: number;
    modeOfPayment?: "CASH" | "CHEQUE" | "ONLINE" | "CREDIT_CARD" | "DEBIT_CARD";
    invoiceStatus?: "PENDING" | "PAID" | "PARTIALLY_PAID" | "CANCELLED";
  }) {
    await assertSchoolAccess(user, body.schoolId);
    let amount = body.invoiceAmount;
    if (amount == null) {
      const structure = await this.repository.findLegacyStructure(body.feeStructureId);
      if (!structure) throw new AppError("Fee structure not found", 404);
      amount = money(structure.amount);
    }
    return this.repository.createInvoice({
      schoolId: body.schoolId,
      studentEnrollmentId: body.studentEnrollmentId,
      feeStructureId: body.feeStructureId,
      invoiceNumber: body.invoiceNumber,
      invoiceDate: body.invoiceDate ?? new Date(),
      invoiceAmount: amount,
      modeOfPayment: body.modeOfPayment ?? "CASH",
      invoiceStatus: body.invoiceStatus ?? "PENDING",
    });
  }

  async markInvoicePaid(user: AuthUser, id: number) {
    const invoice = await this.repository.findInvoice(id);
    if (!invoice) throw new AppError("Invoice not found", 404);
    const school = await assertSchoolAccess(user, invoice.schoolId);
    const paid = await this.repository.markInvoicePaid(id);
    await writeAuditLog({
      action: "FEE_INVOICE_MARKED_PAID",
      entityType: "FeeInvoice",
      entityId: id,
      userId: user.id,
      organizationId: school.organizationId,
      metadata: { schoolId: invoice.schoolId, invoiceNumber: invoice.invoiceNumber, before: invoice.invoiceStatus },
    });
    return paid;
  }

  async applyConcession(user: AuthUser, input: unknown) {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
        feeDueId: z.number().int().positive().optional(),
        amount: z.coerce.number().positive(),
        reason: z.string().min(1),
      })
      .parse(input);
    const school = await assertSchoolAccess(user, body.schoolId);
    const due = body.feeDueId
      ? await prisma.feeDue.findFirst({
          where: {
            id: body.feeDueId,
            studentEnrollmentId: body.studentEnrollmentId,
            schoolId: body.schoolId,
          },
        })
      : await prisma.feeDue.findFirst({
          where: {
            studentEnrollmentId: body.studentEnrollmentId,
            schoolId: body.schoolId,
            status: { not: "CANCELLED" },
          },
          orderBy: { dueDate: "asc" },
        });
    if (!due) throw new AppError("Fee due not found", 404);
    const remaining = Number(due.amountDue) - Number(due.amountPaid) - Number(due.concessionAmount);
    if (body.amount > remaining + 0.001) {
      throw new AppError("Concession exceeds remaining due", 400);
    }
    const concessionAmount = Number(due.concessionAmount) + body.amount;
    const newRemaining = Number(due.amountDue) - Number(due.amountPaid) - concessionAmount;
    const status = newRemaining <= 0 ? "PAID" : Number(due.amountPaid) > 0 ? "PARTIALLY_PAID" : "PENDING";
    const [row, concession] = await prisma.$transaction([
      prisma.feeDue.update({
        where: { id: due.id },
        data: { concessionAmount, status },
      }),
      prisma.feeConcession.create({
        data: {
          schoolId: body.schoolId,
          studentEnrollmentId: body.studentEnrollmentId,
          feeDueId: due.id,
          amount: body.amount,
          reason: body.reason,
          grantedByUserId: user.id,
        },
      }),
    ]);
    await invalidateSchoolDashboards({ schoolId: body.schoolId });
    await writeAuditLog({
      action: "FEE_CONCESSION_GIVEN",
      entityType: "FeeConcession",
      entityId: concession.id,
      userId: user.id,
      organizationId: school.organizationId,
      metadata: {
        schoolId: body.schoolId,
        studentEnrollmentId: body.studentEnrollmentId,
        feeDueId: due.id,
        amount: body.amount,
        reason: body.reason,
      },
    });
    return row;
  }

  async applyRefund(user: AuthUser, input: unknown) {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
        feePaymentId: z.number().int().positive(),
        amount: z.coerce.number().positive(),
        reason: z.string().min(1),
      })
      .parse(input);
    const school = await assertSchoolAccess(user, body.schoolId);
    const payment = await prisma.feePayment.findFirst({
      where: {
        id: body.feePaymentId,
        studentEnrollmentId: body.studentEnrollmentId,
        schoolId: body.schoolId,
      },
      include: { allocations: { include: { feeDue: true } } },
    });
    if (!payment) throw new AppError("Payment not found", 404);

    const priorRefunds = await prisma.feeRefund.aggregate({
      where: { feePaymentId: payment.id },
      _sum: { amount: true },
    });
    const alreadyRefunded = money(priorRefunds._sum.amount ?? 0);
    const refundable = money(Number(payment.amount) - alreadyRefunded);
    if (body.amount > refundable + 0.001) {
      throw new AppError("Refund exceeds remaining payment", 400);
    }

    const refund = await prisma.$transaction(async (tx) => {
      let leftover = money(body.amount);
      let unapplied = money(payment.unappliedAmount);

      const fromUnapplied = money(Math.min(leftover, unapplied));
      leftover = money(leftover - fromUnapplied);
      unapplied = money(unapplied - fromUnapplied);

      for (const alloc of [...payment.allocations].reverse()) {
        if (leftover <= 0) break;
        const allocAmt = money(alloc.amount);
        if (allocAmt <= 0) continue;
        const take = money(Math.min(leftover, allocAmt));
        leftover = money(leftover - take);
        const due = alloc.feeDue;
        const amountPaid = money(Math.max(0, Number(due.amountPaid) - take));
        const remainingDue = money(Number(due.amountDue) - amountPaid - Number(due.concessionAmount));
        await tx.feeDue.update({
          where: { id: due.id },
          data: {
            amountPaid,
            status: remainingDue <= 0 ? "PAID" : amountPaid > 0 ? "PARTIALLY_PAID" : "PENDING",
          },
        });
        const nextAlloc = money(allocAmt - take);
        if (nextAlloc <= 0) {
          await tx.feePaymentAllocation.delete({ where: { id: alloc.id } });
        } else {
          await tx.feePaymentAllocation.update({
            where: { id: alloc.id },
            data: { amount: nextAlloc },
          });
        }
      }

      await tx.feePayment.update({
        where: { id: payment.id },
        data: { unappliedAmount: unapplied },
      });
      return tx.feeRefund.create({
        data: {
          schoolId: body.schoolId,
          studentEnrollmentId: body.studentEnrollmentId,
          feePaymentId: payment.id,
          amount: body.amount,
          reason: body.reason,
          processedByUserId: user.id,
        },
      });
    });
    await invalidateSchoolDashboards({ schoolId: body.schoolId });
    await writeAuditLog({
      action: "FEE_REFUND_RECORDED",
      entityType: "FeeRefund",
      entityId: refund.id,
      userId: user.id,
      organizationId: school.organizationId,
      metadata: {
        schoolId: body.schoolId,
        studentEnrollmentId: body.studentEnrollmentId,
        feePaymentId: payment.id,
        amount: body.amount,
        reason: body.reason,
      },
    });
    return { ok: true };
  }

  async reportSummary(user: AuthUser, schoolId: number, academicYearId: number) {
    assertStaffActor(user);
    await assertSchoolAccess(user, schoolId);
    const scope = await resolveSectionScope(user, schoolId, SCOPES.feesRead, academicYearId);
    const allowedClasses = scopeClassIds(scope);
    const enrollmentFilter = { schoolId, ...feeEnrollmentWhere(scope, academicYearId) };

    const [classes, dues, payments] = await Promise.all([
      prisma.class.findMany({
        where: { schoolId, ...(allowedClasses ? { id: { in: allowedClasses } } : {}) },
        select: { id: true, className: true },
        orderBy: { id: "asc" },
      }),
      prisma.feeDue.findMany({
        where: { schoolId, studentEnrollment: enrollmentFilter },
        select: {
          amountDue: true,
          amountPaid: true,
          concessionAmount: true,
          studentEnrollment: { select: { classId: true } },
        },
      }),
      prisma.feePayment.groupBy({
        by: ["modeOfPayment"],
        where: { schoolId, studentEnrollment: enrollmentFilter },
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);

    const byClassMap = new Map<number, { due: number; paid: number; concession: number }>();
    let totalDue = 0;
    let totalPaid = 0;
    let totalConc = 0;
    for (const d of dues) {
      const due = money(d.amountDue);
      const paid = money(d.amountPaid);
      const conc = money(d.concessionAmount);
      totalDue += due;
      totalPaid += paid;
      totalConc += conc;
      const cur = byClassMap.get(d.studentEnrollment.classId) ?? { due: 0, paid: 0, concession: 0 };
      cur.due += due;
      cur.paid += paid;
      cur.concession += conc;
      byClassMap.set(d.studentEnrollment.classId, cur);
    }

    const collected = payments.reduce((s, p) => s + money(p._sum.amount ?? 0), 0);

    return {
      totals: {
        due: money(totalDue),
        paid: money(totalPaid),
        concession: money(totalConc),
        outstanding: money(Math.max(0, totalDue - totalPaid - totalConc)),
        collected: money(collected),
      },
      byClass: classes.map((cls) => {
        const f = byClassMap.get(cls.id) ?? { due: 0, paid: 0, concession: 0 };
        return {
          classId: cls.id,
          className: cls.className,
          due: money(f.due),
          paid: money(f.paid),
          outstanding: money(Math.max(0, f.due - f.paid - f.concession)),
        };
      }),
      byPaymentMode: payments.map((p) => ({
        mode: p.modeOfPayment,
        amount: money(p._sum.amount ?? 0),
        count: p._count._all,
      })),
    };
  }

  async reportPayments(
    user: AuthUser,
    schoolId: number,
    academicYearId: number,
    opts: {
      classId?: number;
      q?: string;
      from?: Date;
      to?: Date;
      page: number;
      pageSize: number;
    },
  ) {
    assertStaffActor(user);
    await assertSchoolAccess(user, schoolId);
    const scope = await resolveSectionScope(user, schoolId, SCOPES.feesRead, academicYearId);
    const q = opts.q?.trim();
    const studentNameFilter = q
      ? {
          OR: [
            { firstName: { contains: q, mode: "insensitive" as const } },
            { lastName: { contains: q, mode: "insensitive" as const } },
            { admissionNumber: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : undefined;
    const where = {
      schoolId,
      studentEnrollment: {
        ...feeEnrollmentWhere(scope, academicYearId),
        ...(opts.classId ? { classId: opts.classId } : {}),
      },
      ...(opts.from || opts.to
        ? {
            paidAt: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { receiptNumber: { contains: q, mode: "insensitive" as const } },
              { studentEnrollment: { student: studentNameFilter } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.feePayment.count({ where }),
      prisma.feePayment.findMany({
        where,
        include: {
          studentEnrollment: {
            select: {
              id: true,
              rollNumber: true,
              class: { select: { id: true, className: true } },
              section: { select: { sectionName: true } },
              student: {
                select: { id: true, firstName: true, lastName: true, admissionNumber: true },
              },
            },
          },
          collectedBy: {
            select: {
              emailId: true,
              schoolCreatorProfile: { select: { firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { paidAt: "desc" },
        skip: (opts.page - 1) * opts.pageSize,
        take: opts.pageSize,
      }),
    ]);

    return {
      page: opts.page,
      pageSize: opts.pageSize,
      total,
      items: rows.map((p) => {
        const se = p.studentEnrollment;
        const profile = p.collectedBy?.schoolCreatorProfile;
        const collector = profile
          ? `${profile.firstName} ${profile.lastName}`.trim()
          : (p.collectedBy?.emailId ?? null);
        return {
          id: p.id,
          receiptNumber: p.receiptNumber,
          amount: money(p.amount),
          modeOfPayment: p.modeOfPayment,
          paidAt: p.paidAt,
          paidByName: p.paidByName,
          referenceNo: p.referenceNo,
          examOnly: p.examOnly,
          collector,
          student: {
            id: se.student.id,
            name: `${se.student.firstName} ${se.student.lastName}`.trim(),
            admissionNumber: se.student.admissionNumber,
          },
          enrollmentId: se.id,
          rollNumber: se.rollNumber,
          classId: se.class.id,
          className: se.class.className,
          sectionName: se.section?.sectionName ?? null,
        };
      }),
    };
  }

  async reportAging(user: AuthUser, schoolId: number, academicYearId: number) {
    assertStaffActor(user);
    await assertSchoolAccess(user, schoolId);
    const scope = await resolveSectionScope(user, schoolId, SCOPES.feesRead, academicYearId);
    const dues = await prisma.feeDue.findMany({
      where: {
        schoolId,
        studentEnrollment: feeEnrollmentWhere(scope, academicYearId),
        status: { not: "PAID" },
      },
      select: { amountDue: true, amountPaid: true, concessionAmount: true, dueDate: true },
    });

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const d30 = new Date(startOfToday);
    d30.setDate(d30.getDate() - 30);
    const d60 = new Date(startOfToday);
    d60.setDate(d60.getDate() - 60);

    const empty = () => ({ count: 0, amount: 0 });
    const buckets = {
      current: empty(),
      d1_30: empty(),
      d31_60: empty(),
      d60plus: empty(),
    };

    for (const d of dues) {
      const remaining = money(d.amountDue) - money(d.amountPaid) - money(d.concessionAmount);
      if (remaining <= 0) continue;
      const due = d.dueDate;
      let bucket: keyof typeof buckets;
      if (due >= startOfToday) bucket = "current";
      else if (due >= d30) bucket = "d1_30";
      else if (due >= d60) bucket = "d31_60";
      else bucket = "d60plus";
      buckets[bucket].count += 1;
      buckets[bucket].amount = money(buckets[bucket].amount + remaining);
    }

    return {
      buckets: [
        { key: "current", label: "Current", ...buckets.current },
        { key: "d1_30", label: "1–30 days", ...buckets.d1_30 },
        { key: "d31_60", label: "31–60 days", ...buckets.d31_60 },
        { key: "d60plus", label: "60+ days", ...buckets.d60plus },
      ],
    };
  }
}

export const feesService = new FeesService();
