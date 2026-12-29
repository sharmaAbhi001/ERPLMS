import { classAndSection } from "../../common/class-name";
import { Prisma } from "../../generated/prisma";
import { z } from "zod";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { inr, notifyFamilies } from "../../common/notify";
import { assertSchoolAccess, assertStaffActor } from "../../common/schoolAccess";
import { SCOPES, resolveSectionScope, sectionWhere } from "../../common/sectionScope";
import type { AuthUser } from "../../types/express";

/** A family is not reminded again within this many days, however often the button is pressed. */
export const REMIND_AGAIN_AFTER_DAYS = 7;
const EVENT = "FeeReminderSent";

export const reminderSchema = z.object({
  schoolId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  enrollmentIds: z.array(z.number().int().positive()).max(5000).optional(),
});

/** Children with fees past their due date, most owed first. */
export async function overdueFamilies(user: AuthUser, schoolId: number, academicYearId: number) {
  assertStaffActor(user);
  await assertSchoolAccess(user, schoolId);
  const scope = await resolveSectionScope(user, schoolId, SCOPES.feesRead, academicYearId);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const enrollmentWhere = { schoolId, academicYearId, status: { in: ["ACTIVE" as const, "PROMOTED" as const, "GRADUATED" as const] }, ...sectionWhere(scope) };
  const sums = await prisma.feeDue.groupBy({
    by: ["studentEnrollmentId"],
    where: { schoolId, dueDate: { lt: today }, status: { in: ["PENDING", "PARTIALLY_PAID"] }, studentEnrollment: enrollmentWhere },
    _sum: { amountDue: true, amountPaid: true, concessionAmount: true },
    _min: { dueDate: true },
  });
  const n = (v: Prisma.Decimal | null) => Number(v ?? 0);
  const owing = new Map(
    sums
      .map((s) => ({ id: s.studentEnrollmentId, amount: n(s._sum.amountDue) - n(s._sum.amountPaid) - n(s._sum.concessionAmount), since: s._min.dueDate! }))
      .filter((s) => s.amount > 0.005)
      .map((s) => [s.id, s]),
  );
  const ids = [...owing.keys()];
  const [enrollments, reminders] = await Promise.all([
    prisma.studentEnrollment.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        class: { select: { className: true } },
        section: { select: { sectionName: true } },
        student: {
          select: {
            id: true, firstName: true, lastName: true,
            user: { select: { isActive: true } },
            parentStudents: { select: { parent: { select: { user: { select: { isActive: true } } } } } },
          },
        },
      },
    }),
    prisma.domainEvent.groupBy({
      by: ["entityId"],
      where: { schoolId, eventType: EVENT, entityType: "StudentEnrollment", entityId: { in: ids.map(String) } },
      _max: { createdAt: true },
    }),
  ]);
  const remindedAt = new Map(reminders.map((r) => [Number(r.entityId), r._max.createdAt]));
  const waitUntil = Date.now() - REMIND_AGAIN_AFTER_DAYS * 86_400_000;
  return enrollments
    .map((e) => {
      const due = owing.get(e.id)!;
      const last = remindedAt.get(e.id) ?? null;
      const hasLogin = [e.student.user, ...e.student.parentStudents.map((p) => p.parent.user)].some((u) => u?.isActive);
      return {
        enrollmentId: e.id,
        studentId: e.student.id,
        name: `${e.student.firstName} ${e.student.lastName}`,
        className: classAndSection(e.class.className, e.section.sectionName),
        amount: Math.round(due.amount * 100) / 100,
        since: due.since,
        remindedAt: last,
        hasLogin,
        canRemind: hasLogin && (!last || last.getTime() < waitUntil),
      };
    })
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** Messages every overdue family that has a login and was not reminded this week. */
export async function sendFeeReminders(user: AuthUser, input: unknown) {
  const body = reminderSchema.parse(input);
  const wanted = body.enrollmentIds ? new Set(body.enrollmentIds) : null;
  const families = (await overdueFamilies(user, body.schoolId, body.academicYearId)).filter((f) => f.canRemind && (!wanted || wanted.has(f.enrollmentId)));
  if (!families.length) throw new AppError("There is no family to remind right now", 409);
  const amountOf = new Map(families.map((f) => [f.studentId, f.amount]));
  const sent = await notifyFamilies([...amountOf.keys()], body.schoolId, "FEE_REMINDER", (firstName, studentId) => ({
    title: `${inr(amountOf.get(studentId)!)} of ${firstName}'s fees is overdue`,
    body: "Please pay at the school office. If you have already paid, ignore this message.",
  }));
  if (!sent) throw new AppError("The reminders could not be sent. Try again.", 500);
  await prisma.domainEvent.createMany({
    data: families.map((f) => ({ eventType: EVENT, schoolId: body.schoolId, academicYearId: body.academicYearId, actorId: user.id, entityType: "StudentEnrollment", entityId: String(f.enrollmentId) })),
  });
  return { reminded: families.length };
}
