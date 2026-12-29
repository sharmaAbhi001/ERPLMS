import { z } from "zod";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import { getUserOrgId, assertSchoolScope } from "../../common/tenant";
import { seedSchoolRoles } from "../../common/rbac";
import { ensureOrgEnterpriseSubscription, ensureSchoolSubscription } from "../../common/entitlements";
import { invalidateOrgReports } from "../../infrastructure/cache";
import type { AuthUser } from "../../types/express";

const createSchoolSchema = z.object({
  schoolName: z.string().min(1),
  schoolCode: z
    .string()
    .min(2)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  schoolDescription: z.string().optional(),
  schoolAddress: z.string().optional(),
  schoolCity: z.string().optional(),
  schoolState: z.string().optional(),
  schoolZipCode: z.string().optional(),
  schoolCountry: z.string().optional(),
  schoolPhoneNumber: z.string().optional(),
  schoolEmail: z.string().email().optional().or(z.literal("")),
  schoolWebsite: z.string().optional(),
  schoolLogo: z.string().optional(),
  schoolPrimaryColor: z.string().optional(),
  schoolSecondaryColor: z.string().optional(),
  principalName: z.string().optional(),
  boardType: z.string().optional(),
  notes: z.string().optional(),
});

/** "Sunrise Public School" becomes SPS01, or the next free number. */
async function nextSchoolCode(name: string) {
  const letters = name.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const initials = letters.length > 1 ? letters.map((w) => w[0]).join("") : (letters[0] ?? "").slice(0, 3);
  const prefix = initials.length >= 2 ? initials.slice(0, 6) : "SCH";
  const taken = new Set(
    (await prisma.school.findMany({ where: { schoolCode: { startsWith: prefix } }, select: { schoolCode: true } })).map((s) => s.schoolCode),
  );
  for (let n = 1; ; n++) {
    const code = `${prefix}${String(n).padStart(2, "0")}`;
    if (!taken.has(code)) return code;
  }
}

export class SchoolsService {
  async listForUser(user: AuthUser) {
    if (user.isSuperAdmin) {
      return prisma.school.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          organization: { select: { id: true, name: true, slug: true } },
          _count: { select: { academicYears: true, students: true, teachers: true } },
        },
      });
    }
    const orgId = getUserOrgId(user);
    return prisma.school.findMany({
      where: {
        organizationId: orgId,
        ...(user.schoolId ? { id: user.schoolId } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { academicYears: true, students: true, teachers: true } },
      },
    });
  }

  async getById(user: AuthUser, id: number) {
    const school = await prisma.school.findUnique({
      where: { id },
      include: {
        organization: true,
        academicYears: { orderBy: { startDate: "desc" } },
      },
    });
    if (!school) throw new AppError("School not found", 404);
    if (!user.isSuperAdmin) {
      const orgId = getUserOrgId(user);
      if (school.organizationId !== orgId) {
        throw new AppError("Access denied", 403);
      }
      assertSchoolScope(user, school.id, school.organizationId);
    }
    return school;
  }

  async create(user: AuthUser, input: unknown) {
    if (user.schoolId) {
      throw new AppError("School-scoped users cannot create schools", 403);
    }
    const orgId = getUserOrgId(user);
    const body = createSchoolSchema.parse(input);
    const code = body.schoolCode?.toUpperCase() ?? (await nextSchoolCode(body.schoolName));

    const existing = await prisma.school.findUnique({ where: { schoolCode: code } });
    if (existing) throw new AppError("School code already exists", 409);

    const school = await prisma.$transaction(
      async (tx) => {
        const created = await tx.school.create({
          data: {
            organizationId: orgId,
            schoolName: body.schoolName,
            schoolCode: code,
            schoolDescription: body.schoolDescription,
            schoolAddress: body.schoolAddress,
            schoolCity: body.schoolCity,
            schoolState: body.schoolState,
            schoolZipCode: body.schoolZipCode,
            schoolCountry: body.schoolCountry,
            schoolPhoneNumber: body.schoolPhoneNumber,
            schoolEmail: body.schoolEmail || null,
            schoolWebsite: body.schoolWebsite,
            schoolLogo: body.schoolLogo,
            schoolPrimaryColor: body.schoolPrimaryColor,
            schoolSecondaryColor: body.schoolSecondaryColor,
            principalName: body.principalName,
            boardType: body.boardType,
            notes: body.notes,
          },
        });

        await seedSchoolRoles(tx, orgId, created.id);
        return created;
      },
      { maxWait: 15_000, timeout: 60_000 },
    );

    await writeAuditLog({
      action: "SCHOOL_CREATED",
      entityType: "School",
      entityId: school.id,
      userId: user.id,
      organizationId: orgId,
      metadata: { seededSchoolRoles: true },
    });

    await ensureOrgEnterpriseSubscription(orgId);
    await ensureSchoolSubscription(school.id, orgId);
    await invalidateOrgReports(orgId);

    return school;
  }

  async update(user: AuthUser, id: number, input: unknown) {
    await this.getById(user, id);
    if (user.schoolId && user.schoolId !== id) {
      throw new AppError("Access denied", 403);
    }
    const body = createSchoolSchema.partial().parse(input);
    // An emptied box means "not added", not a blank value.
    const { schoolName, schoolCode, ...details } = body;
    const school = await prisma.school.update({
      where: { id },
      data: {
        ...Object.fromEntries(Object.entries(details).map(([key, value]) => [key, value === "" ? null : value])),
        schoolName,
        schoolCode: schoolCode ? schoolCode.toUpperCase() : undefined,
      },
    });
    await writeAuditLog({ action: "SCHOOL_UPDATED", entityType: "School", entityId: id, userId: user.id, organizationId: school.organizationId, metadata: { fields: Object.keys(body) } });
    await invalidateOrgReports(school.organizationId);
    return school;
  }
}

export const schoolsService = new SchoolsService();
