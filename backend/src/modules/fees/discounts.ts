import { z } from "zod";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { invalidateSchoolDashboards } from "../../infrastructure/cache";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { classAndSection } from "../../common/class-name";
import { ifTableExists } from "../../common/optional-table";
import { assertSchoolAccess } from "../../common/schoolAccess";
import type { AuthUser } from "../../types/express";
import { schoolToday } from "../org-reports/report-dates";

const money = (n: number) => Math.round(n * 100) / 100;
const id = z.number().int().positive();

const ruleSchema = z
  .object({
    schoolId: id,
    name: z.string().trim().min(1, "Give the discount a name").max(80),
    kind: z.enum(["SIBLING", "SCHOLARSHIP", "OTHER"]),
    valueType: z.enum(["PERCENT", "FIXED"]),
    value: z.number().positive().max(1_000_000),
    feeTypes: z.array(z.enum(["TUITION", "ANNUAL", "EXAM", "OTHER"])).min(1, "Choose at least one fee"),
  })
  .refine((r) => r.valueType === "FIXED" || r.value <= 100, { message: "A percentage cannot be more than 100", path: ["value"] });

export async function listDiscounts(user: AuthUser, schoolId: number, academicYearId: number) {
  await assertSchoolAccess(user, schoolId);
  const rules = await ifTableExists(
    () =>
      prisma.discountRule.findMany({
        where: { schoolId, isActive: true },
        orderBy: { id: "asc" },
        include: {
          students: {
            where: { studentEnrollment: { academicYearId } },
            include: {
              lines: { select: { amount: true } },
              studentEnrollment: { select: { id: true, class: { select: { className: true } }, section: { select: { sectionName: true } }, student: { select: { id: true, firstName: true, lastName: true } } } },
            },
          },
        },
      }),
    [],
  );
  return rules.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    valueType: r.valueType,
    value: Number(r.value),
    feeTypes: r.feeTypes,
    students: r.students.map((s) => ({
      id: s.id,
      enrollmentId: s.studentEnrollment.id,
      studentId: s.studentEnrollment.student.id,
      name: `${s.studentEnrollment.student.firstName} ${s.studentEnrollment.student.lastName}`,
      className: classAndSection(s.studentEnrollment.class.className, s.studentEnrollment.section.sectionName),
      saved: money(s.lines.reduce((t, l) => t + Number(l.amount), 0)),
    })),
  }));
}

export async function createDiscount(user: AuthUser, input: unknown) {
  const body = ruleSchema.parse(input);
  const school = await assertSchoolAccess(user, body.schoolId);
  const rule = await prisma.discountRule.create({ data: body });
  await writeAuditLog({
    action: "FEE_DISCOUNT_CREATED",
    entityType: "DiscountRule",
    entityId: rule.id,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId: body.schoolId, name: body.name, valueType: body.valueType, value: body.value },
  });
  return rule;
}

/** A discount someone still has stays readable; it only stops being offered. */
export async function retireDiscount(user: AuthUser, ruleId: number) {
  const rule = await prisma.discountRule.findUnique({ where: { id: ruleId }, include: { _count: { select: { students: true } } } });
  if (!rule) throw new AppError("Discount not found", 404);
  await assertSchoolAccess(user, rule.schoolId);
  if (rule._count.students) throw new AppError("Remove the students from this discount first", 409);
  await prisma.discountRule.delete({ where: { id: ruleId } });
  return { id: ruleId };
}

/** Takes the discount off every unpaid fee entry it covers and has not been taken off yet. */
export async function applyStudentDiscount(studentDiscountId: number): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const grant = await tx.studentDiscount.findUnique({ where: { id: studentDiscountId }, include: { rule: true, lines: { select: { feeDueId: true } } } });
    if (!grant) return 0;
    await tx.$queryRaw`SELECT id FROM "FeeDue" WHERE "studentEnrollmentId" = ${grant.studentEnrollmentId} FOR UPDATE`;
    const dues = await tx.feeDue.findMany({
      where: { studentEnrollmentId: grant.studentEnrollmentId, feeLineType: { in: grant.rule.feeTypes }, status: { in: ["PENDING", "PARTIALLY_PAID"] }, id: { notIn: grant.lines.map((l) => l.feeDueId) } },
      include: { lateFee: true },
    });
    let total = 0;
    for (const due of dues) {
      // The late fee is a penalty, so it is never discounted.
      const base = Number(due.amountDue) - Number(due.lateFee?.amount ?? 0);
      const credited = Number(due.amountPaid) + Number(due.concessionAmount);
      const wanted = grant.rule.valueType === "PERCENT" ? (base * Number(grant.rule.value)) / 100 : Number(grant.rule.value);
      const amount = money(Math.min(wanted, base - credited));
      if (amount <= 0) continue;
      const after = money(credited + amount);
      await tx.feeDue.update({
        where: { id: due.id },
        data: { concessionAmount: money(Number(due.concessionAmount) + amount), status: after + 0.001 >= Number(due.amountDue) ? "PAID" : "PARTIALLY_PAID" },
      });
      await tx.studentDiscountLine.create({ data: { studentDiscountId, feeDueId: due.id, amount } });
      total += amount;
    }
    return money(total);
  }, { timeout: 30_000 });
}

/** New fee entries of a student get the discounts the student already has. */
export async function applyDiscountsOf(studentEnrollmentId: number) {
  const grants = await ifTableExists(() => prisma.studentDiscount.findMany({ where: { studentEnrollmentId }, select: { id: true } }), []);
  for (const g of grants) await applyStudentDiscount(g.id);
}

export async function giveDiscount(user: AuthUser, ruleId: number, input: unknown) {
  const { enrollmentIds } = z.object({ enrollmentIds: z.array(id).min(1, "Choose a student").max(500) }).parse(input);
  const rule = await prisma.discountRule.findUnique({ where: { id: ruleId } });
  if (!rule?.isActive) throw new AppError("Discount not found", 404);
  const school = await assertSchoolAccess(user, rule.schoolId);
  const wanted = [...new Set(enrollmentIds)];
  const found = await prisma.studentEnrollment.findMany({ where: { id: { in: wanted }, schoolId: rule.schoolId, status: "ACTIVE" }, select: { id: true } });
  if (found.length !== wanted.length) throw new AppError("Choose students who study in this school", 400);
  const has = new Set((await prisma.studentDiscount.findMany({ where: { discountRuleId: ruleId, studentEnrollmentId: { in: wanted } }, select: { studentEnrollmentId: true } })).map((s) => s.studentEnrollmentId));
  const given = wanted.filter((e) => !has.has(e));
  if (!given.length) throw new AppError("They already have this discount", 409);
  let saved = 0;
  for (const studentEnrollmentId of given) {
    const grant = await prisma.studentDiscount.create({ data: { discountRuleId: ruleId, studentEnrollmentId, grantedByUserId: user.id } });
    const amount = await applyStudentDiscount(grant.id);
    saved += amount;
    await writeAuditLog({
      action: "FEE_DISCOUNT_GIVEN",
      entityType: "StudentDiscount",
      entityId: grant.id,
      userId: user.id,
      organizationId: school.organizationId,
      metadata: { schoolId: rule.schoolId, studentEnrollmentId, amount, reason: rule.name },
    });
  }
  await invalidateSchoolDashboards({ schoolId: rule.schoolId });
  return { given: given.length, saved: money(saved) };
}

/** From today on. What was already due or paid with the discount stays as it was. */
export async function stopDiscount(user: AuthUser, studentDiscountId: number) {
  const grant = await prisma.studentDiscount.findUnique({ where: { id: studentDiscountId }, include: { rule: true } });
  if (!grant) throw new AppError("Discount not found", 404);
  const school = await assertSchoolAccess(user, grant.rule.schoolId);
  const back = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "FeeDue" WHERE "studentEnrollmentId" = ${grant.studentEnrollmentId} FOR UPDATE`;
    const lines = await tx.studentDiscountLine.findMany({ where: { studentDiscountId, feeDue: { amountPaid: 0, dueDate: { gte: schoolToday() } } }, include: { feeDue: true } });
    let total = 0;
    for (const l of lines) {
      const concessionAmount = money(Math.max(0, Number(l.feeDue.concessionAmount) - Number(l.amount)));
      await tx.feeDue.update({ where: { id: l.feeDueId }, data: { concessionAmount, status: concessionAmount > 0 ? (concessionAmount + 0.001 >= Number(l.feeDue.amountDue) ? "PAID" : "PARTIALLY_PAID") : "PENDING" } });
      total += Number(l.amount);
    }
    await tx.studentDiscount.delete({ where: { id: studentDiscountId } });
    return money(total);
  }, { timeout: 30_000 });
  await writeAuditLog({
    action: "FEE_DISCOUNT_STOPPED",
    entityType: "StudentDiscount",
    entityId: studentDiscountId,
    userId: user.id,
    organizationId: school.organizationId,
    metadata: { schoolId: grant.rule.schoolId, studentEnrollmentId: grant.studentEnrollmentId, amount: back, reason: grant.rule.name },
  });
  await invalidateSchoolDashboards({ schoolId: grant.rule.schoolId });
  return { addedBack: back };
}

/** Younger brothers and sisters: every child of the same parent except the oldest. */
export async function findSiblings(user: AuthUser, schoolId: number, academicYearId: number) {
  await assertSchoolAccess(user, schoolId);
  const parents = await prisma.parent.findMany({
    where: { schoolId },
    select: {
      firstName: true,
      lastName: true,
      parentStudents: {
        select: {
          student: {
            select: {
              id: true, firstName: true, lastName: true, dateOfBirth: true,
              enrollments: { where: { academicYearId, status: "ACTIVE" }, select: { id: true, class: { select: { className: true } }, section: { select: { sectionName: true } } } },
            },
          },
        },
      },
    },
  });
  const out = new Map<number, { enrollmentId: number; name: string; className: string; olderSibling: string }>();
  const oldest = new Set<number>();
  for (const p of parents) {
    const kids = p.parentStudents.map((l) => l.student).filter((s) => s.enrollments.length).sort((a, b) => a.dateOfBirth.getTime() - b.dateOfBirth.getTime() || a.id - b.id);
    if (kids.length < 2) continue;
    oldest.add(kids[0]!.enrollments[0]!.id);
    for (const s of kids.slice(1)) {
      const e = s.enrollments[0]!;
      out.set(e.id, { enrollmentId: e.id, name: `${s.firstName} ${s.lastName}`, className: classAndSection(e.class.className, e.section.sectionName), olderSibling: `${kids[0]!.firstName} ${kids[0]!.lastName}` });
    }
  }
  return [...out.values()].filter((s) => !oldest.has(s.enrollmentId)).sort((a, b) => a.name.localeCompare(b.name));
}
