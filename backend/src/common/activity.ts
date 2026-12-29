import type { Prisma } from "../generated/prisma";
import { z } from "zod";
import { prisma } from "../infrastructure/prisma/prisma.client";

/** Filters of the activity page, as audit action prefixes. */
const TOPICS = {
  money: ["FEE_", "BILLING_"],
  people: ["ORG_STAFF_", "ORG_USER_", "ORG_OWNER_", "LEAVE_"],
  access: ["AUTH_", "ORG_ROLE_", "SCHOOL_ROLE_"],
  schools: ["SCHOOL_CREATED", "SCHOOL_UPDATED", "ACADEMIC_", "ORG_SUSPENDED", "ORG_ACTIVATED"],
} as const;

export const activityQuerySchema = z.object({
  topic: z.enum(["money", "people", "access", "schools"]).optional(),
  schoolId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().positive().default(1),
});
export const ACTIVITY_PAGE_SIZE = 25;

/** Newest first. Pass organizationId for an owner; leave it out only for the Super Admin. */
export async function listActivity(query: z.infer<typeof activityQuerySchema>, organizationId?: number) {
  const where: Prisma.AuditLogWhereInput = {
    ...(organizationId ? { organizationId } : {}),
    ...(query.topic ? { OR: TOPICS[query.topic].map((p) => ({ action: { startsWith: p } })) } : {}),
    ...(query.schoolId
      ? { AND: [{ OR: [{ metadata: { path: ["schoolId"], equals: query.schoolId } }, { entityType: "School", entityId: String(query.schoolId) }] }] }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * ACTIVITY_PAGE_SIZE,
      take: ACTIVITY_PAGE_SIZE,
      include: { user: { select: { emailId: true } }, organization: { select: { name: true } } },
    }),
  ]);
  const meta = (m: unknown) => (m && typeof m === "object" ? (m as Record<string, unknown>) : {});
  const schoolOf = (r: (typeof rows)[number]) => {
    const id = r.entityType === "School" ? Number(r.entityId) : Number(meta(r.metadata).schoolId);
    return Number.isInteger(id) && id > 0 ? id : null;
  };
  const schoolIds = [...new Set(rows.map(schoolOf).filter((id): id is number => id !== null))];
  const enrollmentIds = [...new Set(rows.map((r) => Number(meta(r.metadata).studentEnrollmentId)).filter((id) => Number.isInteger(id) && id > 0))];
  const [schools, enrollments] = await Promise.all([
    prisma.school.findMany({ where: { id: { in: schoolIds }, ...(organizationId ? { organizationId } : {}) }, select: { id: true, schoolName: true } }),
    prisma.studentEnrollment.findMany({
      where: { id: { in: enrollmentIds }, ...(organizationId ? { school: { organizationId } } : {}) },
      select: { id: true, student: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  const schoolName = new Map(schools.map((s) => [s.id, s.schoolName]));
  const studentName = new Map(enrollments.map((e) => [e.id, `${e.student.firstName} ${e.student.lastName}`]));
  return {
    total,
    pageSize: ACTIVITY_PAGE_SIZE,
    items: rows.map((r) => {
      const m = meta(r.metadata);
      return {
        id: r.id,
        action: r.action,
        at: r.createdAt,
        by: r.user?.emailId ?? null,
        organization: r.organization?.name ?? null,
        school: schoolName.get(schoolOf(r) ?? 0) ?? null,
        student: studentName.get(Number(m.studentEnrollmentId)) ?? null,
        amount: typeof m.amount === "number" ? m.amount : null,
        reason: typeof m.reason === "string" ? m.reason : null,
      };
    }),
  };
}
