import { prisma } from "../../infrastructure/prisma/prisma.client";
import type {
  ClassFeeLine,
  FeeDue,
  FeeFrequency,
  FeeLineType,
  Prisma,
} from "../../generated/prisma";

export type DbClient = Prisma.TransactionClient | typeof prisma;

const WATERFALL_LINE_TYPES: FeeLineType[] = ["OTHER", "ANNUAL", "TUITION"];

const paymentFeeDueSelect = {
  id: true,
  periodKey: true,
  feeLineType: true,
  amountDue: true,
  amountPaid: true,
  status: true,
  classFeeLine: { select: { label: true } },
} as const;

/** Year-level dues (once): annual + one-time other. Monthly other/tuition bundle by calendar month. */
function isYearLevelPeriod(periodKey: string, feeLineType: FeeLineType): boolean {
  if (feeLineType === "ANNUAL") return true;
  if (periodKey === "ANNUAL" || periodKey === "TUITION-ANNUAL") return true;
  if (periodKey.endsWith(":ANNUAL")) return true;
  return false;
}

/** Sort key YYYY-MM for month/quarter dues. Academic quarters use dueDate month. */
function monthBucketKey(periodKey: string, dueDate: Date): string {
  const ym = periodKey.match(/(\d{4}-\d{2})/);
  if (ym) return ym[1];
  const y = dueDate.getUTCFullYear();
  const m = String(dueDate.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function typeRankInYear(t: FeeLineType): number {
  if (t === "ANNUAL") return 0;
  if (t === "OTHER") return 1;
  if (t === "TUITION") return 2;
  return 9;
}

function typeRankInMonth(t: FeeLineType): number {
  if (t === "OTHER") return 0;
  if (t === "TUITION") return 1;
  return 9;
}

export class FeesRepository {
  protected readonly db = prisma;

  findYear(schoolId: number, academicYearId: number) {
    return this.db.academicYear.findFirst({
      where: { id: academicYearId, schoolId },
    });
  }

  findClass(schoolId: number, classId: number) {
    return this.db.class.findFirst({
      where: { id: classId, schoolId },
    });
  }

  listClasses(schoolId: number) {
    return this.db.class.findMany({
      where: { schoolId },
      orderBy: { className: "asc" },
      select: { id: true, className: true, classCode: true },
    });
  }

  findStructure(params: {
    schoolId: number;
    academicYearId: number;
    classId: number;
  }) {
    return this.db.classFeeStructure.findFirst({
      where: {
        schoolId: params.schoolId,
        academicYearId: params.academicYearId,
        classId: params.classId,
      },
      include: { lines: { orderBy: [{ feeLineType: "asc" }, { id: "asc" }] } },
    });
  }

  listStructuresForYear(schoolId: number, academicYearId: number) {
    return this.db.classFeeStructure.findMany({
      where: { schoolId, academicYearId },
      include: {
        class: { select: { id: true, className: true, classCode: true } },
        lines: { orderBy: [{ feeLineType: "asc" }, { id: "asc" }] },
        _count: { select: { assignments: true } },
      },
      orderBy: { classId: "asc" },
    });
  }

  async upsertStructure(params: {
    schoolId: number;
    academicYearId: number;
    classId: number;
    name: string;
    lines: Array<{
      feeLineType: FeeLineType;
      label?: string | null;
      amount: number;
      frequency: FeeFrequency;
      priority: number;
    }>;
  }) {
    // Neon/pgbouncer drops long interactive transactions (P2028). Keep work short + raise timeout.
    return this.db.$transaction(
      async (tx) => {
        const existing = await tx.classFeeStructure.findUnique({
          where: {
            academicYearId_classId: {
              academicYearId: params.academicYearId,
              classId: params.classId,
            },
          },
          include: { lines: true },
        });

        if (!existing) {
          return tx.classFeeStructure.create({
            data: {
              schoolId: params.schoolId,
              academicYearId: params.academicYearId,
              classId: params.classId,
              name: params.name,
              isActive: true,
              lines: {
                create: params.lines.map((line) => ({
                  feeLineType: line.feeLineType,
                  label: line.label ?? null,
                  amount: line.amount,
                  frequency: line.frequency,
                  priority: line.priority,
                })),
              },
            },
            include: {
              lines: { orderBy: [{ feeLineType: "asc" }, { id: "asc" }] },
            },
          });
        }

        const lineIds = existing.lines.map((l) => l.id);
        let lockedLineIds = new Set<number>();

        if (lineIds.length) {
          const paidDues = await tx.feeDue.findMany({
            where: {
              classFeeLineId: { in: lineIds },
              amountPaid: { gt: 0 },
            },
            select: { classFeeLineId: true },
          });
          lockedLineIds = new Set(paidDues.map((d) => d.classFeeLineId));
          const removable = lineIds.filter((id) => !lockedLineIds.has(id));

          if (removable.length) {
            await tx.feeDue.deleteMany({
              where: {
                classFeeLineId: { in: removable },
                amountPaid: 0,
              },
            });
            await tx.classFeeLine.deleteMany({
              where: { id: { in: removable } },
            });
          }
        }

        await tx.classFeeStructure.update({
          where: { id: existing.id },
          data: { name: params.name, isActive: true },
        });

        // Lines still present: locked (paid) and any edge leftovers
        const remaining = await tx.classFeeLine.findMany({
          where: { classFeeStructureId: existing.id },
        });

        const matchKey = (type: FeeLineType, label: string | null | undefined) =>
          `${type}::${label ?? ""}`;

        const remainingByKey = new Map(
          remaining.map((l) => [matchKey(l.feeLineType, l.label), l]),
        );

        const toCreate: Array<{
          classFeeStructureId: number;
          feeLineType: FeeLineType;
          label: string | null;
          amount: number;
          frequency: FeeFrequency;
          priority: number;
        }> = [];

        for (const line of params.lines) {
          const key = matchKey(line.feeLineType, line.label ?? null);
          const match = remainingByKey.get(key);
          if (match) {
            remainingByKey.delete(key);
            // Never rewrite a line that already has payments
            if (lockedLineIds.has(match.id)) continue;
            await tx.classFeeLine.update({
              where: { id: match.id },
              data: {
                amount: line.amount,
                frequency: line.frequency,
                priority: line.priority,
                label: line.label ?? null,
              },
            });
          } else {
            toCreate.push({
              classFeeStructureId: existing.id,
              feeLineType: line.feeLineType,
              label: line.label ?? null,
              amount: line.amount,
              frequency: line.frequency,
              priority: line.priority,
            });
          }
        }

        if (toCreate.length) {
          await tx.classFeeLine.createMany({ data: toCreate });
        }

        return tx.classFeeStructure.findUniqueOrThrow({
          where: { id: existing.id },
          include: {
            lines: { orderBy: [{ feeLineType: "asc" }, { id: "asc" }] },
          },
        });
      },
      {
        maxWait: 10_000,
        timeout: 30_000,
      },
    );
  }

  listActiveEnrollments(params: {
    schoolId: number;
    academicYearId: number;
    classId: number;
    sectionId?: number;
  }) {
    return this.db.studentEnrollment.findMany({
      where: {
        schoolId: params.schoolId,
        academicYearId: params.academicYearId,
        classId: params.classId,
        // Children who moved up keep their place in last year's list, so arrears stay payable.
        status: { in: ["ACTIVE", "PROMOTED", "GRADUATED"] },
        ...(params.sectionId ? { sectionId: params.sectionId } : {}),
      },
      orderBy: [{ rollNumber: "asc" }],
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        section: {
          select: { id: true, sectionName: true, sectionCode: true },
        },
        feeDues: {
          where: { status: { not: "CANCELLED" } },
          select: {
            periodKey: true,
            feeLineType: true,
            amountDue: true,
            amountPaid: true,
            concessionAmount: true,
            status: true,
          },
        },
        studentFeeAssignments: { select: { id: true } },
      },
    });
  }

  listSectionsForClass(classId: number) {
    return this.db.section.findMany({
      where: { classId },
      orderBy: { sectionName: "asc" },
      select: { id: true, sectionName: true, sectionCode: true },
    });
  }

  findEnrollment(id: number) {
    return this.db.studentEnrollment.findUnique({
      where: { id },
      include: {
        student: true,
        academicYear: true,
        class: true,
        section: true,
        school: true,
      },
    });
  }

  async nextReceiptNumber(client: DbClient, schoolId: number, paidAt: Date) {
    const year = paidAt.getUTCFullYear();
    const prefix = `RCP-${schoolId}-${year}-`;
    const likePattern = `${prefix}%`;
    // GREATEST so we skip legacy RCP-{school}-{year}-{paymentId} numbers when
    // receiptSeq was never backfilled (db push) or a failed txn rolled it back.
    const rows = await client.$queryRaw<Array<{ receiptSeq: number }>>`
      UPDATE "School" s
      SET "receiptSeq" = GREATEST(
        s."receiptSeq" + 1,
        COALESCE((
          SELECT MAX(
            CASE
              WHEN fp."receiptNumber" LIKE ${likePattern}
                AND split_part(fp."receiptNumber", '-', 4) ~ '^[0-9]+$'
              THEN CAST(split_part(fp."receiptNumber", '-', 4) AS INTEGER)
              ELSE 0
            END
          )
          FROM "FeePayment" fp
          WHERE fp."schoolId" = s.id
        ), 0) + 1
      )
      WHERE s.id = ${schoolId}
      RETURNING "receiptSeq"
    `;
    const seq = Number(rows[0]?.receiptSeq ?? 1);
    return `${prefix}${String(seq).padStart(6, "0")}`;
  }

  getReceiptSettings(schoolId: number) {
    return this.db.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        schoolName: true,
        schoolAddress: true,
        schoolCity: true,
        schoolState: true,
        schoolZipCode: true,
        schoolPhoneNumber: true,
        schoolEmail: true,
        schoolLogo: true,
        gstin: true,
        receiptPrintFormat: true,
        receiptCopies: true,
      },
    });
  }

  updateReceiptSettings(
    schoolId: number,
    data: {
      receiptPrintFormat?: "THERMAL_80" | "A4" | "A4_HALF";
      receiptCopies?: number;
    },
  ) {
    return this.db.school.update({
      where: { id: schoolId },
      data,
      select: {
        receiptPrintFormat: true,
        receiptCopies: true,
      },
    });
  }

  hasAssignment(enrollmentId: number) {
    return this.db.studentFeeAssignment.findUnique({
      where: { studentEnrollmentId: enrollmentId },
      select: { id: true },
    });
  }

  countDues(enrollmentId: number) {
    return this.db.feeDue.count({
      where: {
        studentEnrollmentId: enrollmentId,
        status: { not: "CANCELLED" },
      },
    });
  }

  findPayment(id: number) {
    return this.db.feePayment.findUnique({
      where: { id },
      include: {
        allocations: {
          include: {
            feeDue: {
              select: paymentFeeDueSelect,
            },
          },
        },
        studentEnrollment: {
          include: {
            student: true,
            class: true,
            section: true,
            school: true,
          },
        },
      },
    });
  }

  listPayments(enrollmentId: number) {
    return this.db.feePayment.findMany({
      where: { studentEnrollmentId: enrollmentId },
      include: {
        allocations: {
          include: {
            feeDue: {
              select: paymentFeeDueSelect,
            },
          },
        },
      },
      orderBy: { paidAt: "desc" },
    });
  }

  sumOutstandingForEnrollment(enrollmentId: number) {
    return this.db.feeDue.findMany({
      where: {
        studentEnrollmentId: enrollmentId,
        status: { in: ["PENDING", "PARTIALLY_PAID", "PAID"] },
      },
      select: { amountDue: true, amountPaid: true, status: true },
    });
  }

  listDuesForEnrollment(enrollmentId: number) {
    return this.db.feeDue.findMany({
      where: {
        studentEnrollmentId: enrollmentId,
        status: { not: "CANCELLED" },
      },
      select: {
        periodKey: true,
        feeLineType: true,
        amountDue: true,
        amountPaid: true,
        concessionAmount: true,
        status: true,
      },
    });
  }

  findAssignment(enrollmentId: number) {
    return this.db.studentFeeAssignment.findUnique({
      where: { studentEnrollmentId: enrollmentId },
      include: {
        classFeeStructure: {
          include: { lines: true, academicYear: true },
        },
      },
    });
  }

  createAssignment(
    client: DbClient,
    data: {
      schoolId: number;
      studentEnrollmentId: number;
      classFeeStructureId: number;
    },
  ) {
    return client.studentFeeAssignment.upsert({
      where: { studentEnrollmentId: data.studentEnrollmentId },
      create: data,
      update: {
        classFeeStructureId: data.classFeeStructureId,
        assignedAt: new Date(),
      },
    });
  }

  listOpenDuesForWaterfall(enrollmentId: number, examOnly: boolean, client: DbClient = this.db) {
    return client.feeDue.findMany({
      where: {
        studentEnrollmentId: enrollmentId,
        status: { in: ["PENDING", "PARTIALLY_PAID"] },
        ...(examOnly
          ? { feeLineType: "EXAM" }
          : { feeLineType: { in: WATERFALL_LINE_TYPES } }),
      },
      include: { classFeeLine: true },
      orderBy: [{ dueDate: "asc" }, { periodKey: "asc" }, { id: "asc" }],
    });
  }

  /**
   * Year-level first (Annual, then one-time Other), then oldest month:
   * that month's Other (lab) then Tuition, then the next month.
   */
  sortForWaterfall(
    dues: Array<FeeDue & { classFeeLine: ClassFeeLine }>,
  ): Array<FeeDue & { classFeeLine: ClassFeeLine }> {
    return [...dues].sort((a, b) => {
      const aYear = isYearLevelPeriod(a.periodKey, a.feeLineType);
      const bYear = isYearLevelPeriod(b.periodKey, b.feeLineType);
      if (aYear !== bYear) return aYear ? -1 : 1;

      if (!aYear) {
        const am = monthBucketKey(a.periodKey, a.dueDate);
        const bm = monthBucketKey(b.periodKey, b.dueDate);
        const mc = am.localeCompare(bm);
        if (mc !== 0) return mc;
        const tr = typeRankInMonth(a.feeLineType) - typeRankInMonth(b.feeLineType);
        if (tr !== 0) return tr;
      } else {
        const tr = typeRankInYear(a.feeLineType) - typeRankInYear(b.feeLineType);
        if (tr !== 0) return tr;
      }

      const pr = a.classFeeLine.priority - b.classFeeLine.priority;
      if (pr !== 0) return pr;
      const dd = a.dueDate.getTime() - b.dueDate.getTime();
      if (dd !== 0) return dd;
      const pk = a.periodKey.localeCompare(b.periodKey);
      if (pk !== 0) return pk;
      return a.id - b.id;
    });
  }

  async createDuesMissing(
    client: DbClient,
    specs: Array<{
      schoolId: number;
      studentEnrollmentId: number;
      classFeeLineId: number;
      feeLineType: FeeLineType;
      periodKey: string;
      dueDate: Date;
      amountDue: number;
    }>,
  ) {
    if (!specs.length) return;
    await client.feeDue.createMany({
      data: specs.map((spec) => ({
        schoolId: spec.schoolId,
        studentEnrollmentId: spec.studentEnrollmentId,
        classFeeLineId: spec.classFeeLineId,
        feeLineType: spec.feeLineType,
        periodKey: spec.periodKey,
        dueDate: spec.dueDate,
        amountDue: spec.amountDue,
        amountPaid: 0,
        status: "PENDING" as const,
      })),
      skipDuplicates: true,
    });
  }

  listCategories(schoolId: number) {
    return this.db.feeCategory.findMany({
      where: { schoolId },
      include: { feeStructures: true },
      orderBy: { categoryName: "asc" },
    });
  }

  createCategory(data: {
    schoolId: number;
    categoryName: string;
    categoryCode: string;
    categoryDescription?: string;
  }) {
    return this.db.feeCategory.create({ data });
  }

  createLegacyStructure(data: {
    schoolId: number;
    feeCategoryId: number;
    structureName: string;
    structureCode: string;
    structureDescription?: string;
    amount: number;
  }) {
    return this.db.feeStructure.create({ data });
  }

  listInvoices(schoolId: number) {
    return this.db.feeInvoice.findMany({
      where: { schoolId },
      include: {
        studentEnrollment: { include: { student: true, class: true } },
        feeStructure: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  createInvoice(data: {
    schoolId: number;
    studentEnrollmentId: number;
    feeStructureId: number;
    invoiceNumber: string;
    invoiceDate: Date;
    invoiceAmount: number;
    modeOfPayment: "CASH" | "CHEQUE" | "ONLINE" | "CREDIT_CARD" | "DEBIT_CARD";
    invoiceStatus: "PENDING" | "PAID" | "PARTIALLY_PAID" | "CANCELLED";
  }) {
    return this.db.feeInvoice.create({ data });
  }

  findLegacyStructure(id: number) {
    return this.db.feeStructure.findUnique({ where: { id } });
  }

  findInvoice(id: number) {
    return this.db.feeInvoice.findUnique({ where: { id } });
  }

  markInvoicePaid(id: number) {
    return this.db.feeInvoice.update({
      where: { id },
      data: { invoiceStatus: "PAID" },
    });
  }
}

export const feesRepository = new FeesRepository();
