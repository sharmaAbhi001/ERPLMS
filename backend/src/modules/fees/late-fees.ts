import { z } from "zod";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { invalidateSchoolDashboards } from "../../infrastructure/cache";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { ifTableExists } from "../../common/optional-table";
import { assertSchoolAccess } from "../../common/schoolAccess";
import type { AuthUser } from "../../types/express";
import { isoDay, schoolToday } from "../org-reports/report-dates";

/**
 * A late fee is added to the fee entry itself (FeeDue.amountDue), so totals, receipts and
 * reports need no special case. LateFeeCharge remembers how much of it is late fee.
 */
const ruleSchema = z
  .object({
    schoolId: z.number().int().positive(),
    enabled: z.boolean(),
    kind: z.enum(["ONCE", "PER_DAY"]),
    amount: z.number().positive().max(100_000),
    graceDays: z.number().int().min(0).max(90),
    maxAmount: z.number().positive().max(1_000_000).nullable(),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .refine((r) => r.kind === "ONCE" || r.maxAmount !== null, { message: "Set the most a family can be charged", path: ["maxAmount"] });

const present = (r: { enabled: boolean; kind: string; amount: unknown; graceDays: number; maxAmount: unknown; startsOn: Date }) => ({
  enabled: r.enabled,
  kind: r.kind,
  amount: Number(r.amount),
  graceDays: r.graceDays,
  maxAmount: r.maxAmount === null ? null : Number(r.maxAmount),
  startsOn: isoDay(r.startsOn),
});

export async function getLateFeeRule(user: AuthUser, schoolId: number) {
  await assertSchoolAccess(user, schoolId);
  const rule = await ifTableExists(() => prisma.lateFeeRule.findUnique({ where: { schoolId } }), null);
  return rule ? present(rule) : null;
}

export async function saveLateFeeRule(user: AuthUser, input: unknown) {
  const { schoolId, ...body } = ruleSchema.parse(input);
  const school = await assertSchoolAccess(user, schoolId);
  const data = { ...body, maxAmount: body.kind === "ONCE" ? null : body.maxAmount, startsOn: new Date(`${body.startsOn}T00:00:00.000Z`) };
  const rule = await prisma.lateFeeRule.upsert({ where: { schoolId }, create: { schoolId, ...data }, update: data });
  await writeAuditLog({
    action: "FEE_LATE_FEE_RULE_CHANGED",
    entityType: "LateFeeRule",
    entityId: schoolId,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId, ...present(rule), amount: undefined },
  });
  return { rule: present(rule), charged: await applyLateFees(schoolId) };
}

/**
 * Brings every overdue entry of the school up to today's late fee. Safe to run any number of
 * times: it works towards a target, never lowers a charge, and skips waived ones.
 */
export async function applyLateFees(schoolId: number, today = schoolToday()): Promise<number> {
  const rule = await prisma.lateFeeRule.findUnique({ where: { schoolId } });
  if (!rule?.enabled) return 0;
  const day = isoDay(today);
  const cap = rule.maxAmount ?? 1_000_000;
  const perDay = rule.kind === "PER_DAY";
  const charged = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`late_fee:${schoolId}`}))`;
    return tx.$executeRaw`
      WITH late AS (
        SELECT d.id, COALESCE(c.amount, 0) AS had,
               LEAST(
                 CASE WHEN ${perDay} THEN ${rule.amount}::numeric * ((${day}::date - d."dueDate"::date) - ${rule.graceDays}::int) ELSE ${rule.amount}::numeric END,
                 ${cap}::numeric
               ) AS target
        FROM "FeeDue" d
        JOIN "StudentEnrollment" e ON e.id = d."studentEnrollmentId" AND e.status IN ('ACTIVE', 'PROMOTED')
        LEFT JOIN "LateFeeCharge" c ON c."feeDueId" = d.id
        WHERE d."schoolId" = ${schoolId}
          AND d.status IN ('PENDING', 'PARTIALLY_PAID')
          AND d."dueDate"::date >= ${isoDay(rule.startsOn)}::date
          AND (${day}::date - d."dueDate"::date) > ${rule.graceDays}::int
          AND c."waivedAt" IS NULL
          AND d."amountPaid" + d."concessionAmount" < d."amountDue" - COALESCE(c.amount, 0)
        FOR UPDATE OF d
      ), raised AS (
        UPDATE "FeeDue" d SET "amountDue" = d."amountDue" + late.target - late.had, "updatedAt" = now()
        FROM late WHERE d.id = late.id AND late.target > late.had
      )
      INSERT INTO "LateFeeCharge" ("feeDueId", amount, "updatedAt")
      SELECT id, target, now() FROM late WHERE target > had
      ON CONFLICT ("feeDueId") DO UPDATE SET amount = EXCLUDED.amount, "updatedAt" = now()`;
  });
  if (charged) await invalidateSchoolDashboards({ schoolId });
  return charged;
}

/** Removes the unpaid part of one student's late fees and stops charging those entries. */
export async function waiveLateFees(user: AuthUser, input: unknown) {
  const body = z.object({ schoolId: z.number().int().positive(), studentEnrollmentId: z.number().int().positive(), reason: z.string().trim().min(1, "Write a reason").max(300) }).parse(input);
  const school = await assertSchoolAccess(user, body.schoolId);
  const removed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "FeeDue" WHERE "studentEnrollmentId" = ${body.studentEnrollmentId} FOR UPDATE`;
    const charges = await tx.lateFeeCharge.findMany({
      where: { waivedAt: null, amount: { gt: 0 }, feeDue: { schoolId: body.schoolId, studentEnrollmentId: body.studentEnrollmentId, status: { in: ["PENDING", "PARTIALLY_PAID"] } } },
      include: { feeDue: true },
    });
    let total = 0;
    for (const c of charges) {
      const paid = Number(c.feeDue.amountPaid) + Number(c.feeDue.concessionAmount);
      const open = Number(c.feeDue.amountDue) - paid;
      const cut = Math.round(Math.min(Number(c.amount), Math.max(0, open)) * 100) / 100;
      const amountDue = Math.round((Number(c.feeDue.amountDue) - cut) * 100) / 100;
      await tx.feeDue.update({ where: { id: c.feeDueId }, data: { amountDue, status: paid + 0.001 >= amountDue ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "PENDING" } });
      await tx.lateFeeCharge.update({ where: { feeDueId: c.feeDueId }, data: { amount: Number(c.amount) - cut, waivedAt: new Date() } });
      total += cut;
    }
    return Math.round(total * 100) / 100;
  });
  if (!removed) throw new AppError("This student has no late fee to remove", 409);
  await writeAuditLog({
    action: "FEE_LATE_FEE_REMOVED",
    entityType: "StudentEnrollment",
    entityId: body.studentEnrollmentId,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId: body.schoolId, studentEnrollmentId: body.studentEnrollmentId, amount: removed, reason: body.reason },
  });
  await invalidateSchoolDashboards({ schoolId: body.schoolId });
  return { removed };
}

/** Unpaid late fee per enrolment, for the fee pages. */
export async function lateFeesOf(enrollmentIds: number[]): Promise<Map<number, number>> {
  const rows = await ifTableExists(
    () =>
      prisma.lateFeeCharge.findMany({
        where: { amount: { gt: 0 }, waivedAt: null, feeDue: { studentEnrollmentId: { in: enrollmentIds }, status: { in: ["PENDING", "PARTIALLY_PAID"] } } },
        select: { amount: true, feeDue: { select: { studentEnrollmentId: true, amountDue: true, amountPaid: true, concessionAmount: true } } },
      }),
    [],
  );
  const out = new Map<number, number>();
  for (const r of rows) {
    const open = Number(r.feeDue.amountDue) - Number(r.feeDue.amountPaid) - Number(r.feeDue.concessionAmount);
    out.set(r.feeDue.studentEnrollmentId, (out.get(r.feeDue.studentEnrollmentId) ?? 0) + Math.min(open, Number(r.amount)));
  }
  return out;
}

/** Every school that switched late fees on. Called by the server a few times a day. */
export async function applyAllLateFees() {
  const rules = await ifTableExists(() => prisma.lateFeeRule.findMany({ where: { enabled: true }, select: { schoolId: true } }), []);
  for (const { schoolId } of rules) {
    try {
      await applyLateFees(schoolId);
    } catch (error) {
      console.warn(`Late fees for school ${schoolId} failed`, error);
    }
  }
}
