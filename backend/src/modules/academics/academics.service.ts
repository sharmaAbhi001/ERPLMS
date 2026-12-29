import { z } from "zod";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { markMoved } from "../year-move/mark-moved";
import { writeAuditLog } from "../../common/audit";
import { getUserOrgId } from "../../common/tenant";
import { invalidateOrgReports } from "../../infrastructure/cache";
import type { AuthUser } from "../../types/express";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheInvalidate,
  cacheKeys,
} from "../../infrastructure/cache";

const createSessionSchema = z.object({
  schoolId: z.number().int().positive(),
  academicYear: z.string().min(1),
  academicYearCode: z.string().min(1),
  academicYearDescription: z.string().optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(),
});

const createTermSchema = z.object({
  schoolId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  termName: z.string().min(1),
  termCode: z.string().min(1),
  termDescription: z.string().optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

const createClassSchema = z.object({
  schoolId: z.number().int().positive(),
  className: z.string().min(1),
  classCode: z.string().min(1),
  classDescription: z.string().optional(),
});

const createSectionSchema = z.object({
  classId: z.number().int().positive(),
  sectionName: z.string().min(1),
  sectionCode: z.string().min(1),
  sectionDescription: z.string().optional(),
});

async function assertSchoolAccess(user: AuthUser, schoolId: number) {
  const school = await prisma.school.findUnique({ where: { id: schoolId } });
  if (!school) throw new AppError("School not found", 404);
  if (!user.isSuperAdmin) {
    const orgId = getUserOrgId(user);
    if (school.organizationId !== orgId) throw new AppError("Access denied", 403);
    if (user.schoolId && user.schoolId !== schoolId) {
      throw new AppError("Access denied", 403);
    }
  }
  return school;
}

export class AcademicsService {
  async listSessions(user: AuthUser, schoolId: number) {
    await assertSchoolAccess(user, schoolId);
    return cacheGetOrSet(cacheKeys.sessions(schoolId), CACHE_TTL.lookup, () =>
      prisma.academicYear.findMany({
        where: { schoolId },
        orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
        include: { _count: { select: { terms: true, studentEnrollments: true } } },
      }),
    );
  }

  async getSession(user: AuthUser, id: number) {
    const session = await cacheGetOrSet(cacheKeys.session(id), CACHE_TTL.lookup, async () => {
      const row = await prisma.academicYear.findUnique({
        where: { id },
        include: {
          school: true,
          terms: { orderBy: { startDate: "asc" } },
        },
      });
      if (!row) throw new AppError("Academic session not found", 404);
      return row;
    });
    await assertSchoolAccess(user, session.schoolId);
    return session;
  }

  async createSession(user: AuthUser, input: unknown) {
    const body = createSessionSchema.parse(input);
    if (body.endDate < body.startDate) {
      throw new AppError("End date must be after start date", 400);
    }
    await assertSchoolAccess(user, body.schoolId);

    const status = body.status ?? "DRAFT";
    if (status === "ACTIVE") {
      await prisma.academicYear.updateMany({
        where: { schoolId: body.schoolId, status: "ACTIVE" },
        data: { status: "ARCHIVED", isCurrent: false },
      });
    }

    const session = await prisma.academicYear.create({
      data: {
        schoolId: body.schoolId,
        academicYear: body.academicYear,
        academicYearCode: body.academicYearCode.toUpperCase(),
        academicYearDescription: body.academicYearDescription,
        startDate: body.startDate,
        endDate: body.endDate,
        status,
        isCurrent: status === "ACTIVE",
      },
    });

    await writeAuditLog({
      action: "ACADEMIC_SESSION_CREATED",
      entityType: "AcademicYear",
      entityId: session.id,
      userId: user.id,
      organizationId: (await prisma.school.findUnique({ where: { id: body.schoolId } }))
        ?.organizationId,
    });

    await this.invalidateSchoolSessions(body.schoolId);
    return session;
  }

  async updateSessionStatus(
    user: AuthUser,
    id: number,
    status: "DRAFT" | "ACTIVE" | "ARCHIVED",
  ) {
    const session = await this.getSession(user, id);

    if (status === "ACTIVE") {
      await prisma.academicYear.updateMany({
        where: {
          schoolId: session.schoolId,
          status: "ACTIVE",
          id: { not: id },
        },
        data: { status: "ARCHIVED", isCurrent: false },
      });
    }

    const updated = await prisma.academicYear.update({
      where: { id },
      data: {
        status,
        isCurrent: status === "ACTIVE",
      },
    });
    if (status === "ACTIVE") await markMoved(prisma, session.schoolId, id);

    await writeAuditLog({
      action: "ACADEMIC_SESSION_STATUS",
      entityType: "AcademicYear",
      entityId: id,
      userId: user.id,
      metadata: { status },
    });

    await this.invalidateSchoolSessions(session.schoolId);
    return updated;
  }

  async listTerms(user: AuthUser, academicYearId: number) {
    const session = await this.getSession(user, academicYearId);
    return cacheGetOrSet(
      cacheKeys.terms(session.schoolId, academicYearId),
      CACHE_TTL.lookup,
      () =>
        prisma.term.findMany({
          where: { academicYearId },
          orderBy: { startDate: "asc" },
        }),
    );
  }

  async createTerm(user: AuthUser, input: unknown) {
    const body = createTermSchema.parse(input);
    const session = await this.getSession(user, body.academicYearId);
    if (session.schoolId !== body.schoolId) {
      throw new AppError("School / academic year mismatch", 400);
    }
    const term = await prisma.term.create({
      data: {
        schoolId: body.schoolId,
        academicYearId: body.academicYearId,
        termName: body.termName,
        termCode: body.termCode.toUpperCase(),
        termDescription: body.termDescription,
        startDate: body.startDate,
        endDate: body.endDate,
      },
    });
    await cacheInvalidate(
      cacheKeys.terms(body.schoolId, body.academicYearId),
      cacheKeys.session(body.academicYearId),
    );
    return term;
  }

  async listClasses(user: AuthUser, schoolId: number) {
    await assertSchoolAccess(user, schoolId);
    return cacheGetOrSet(cacheKeys.classes(schoolId), CACHE_TTL.lookup, () =>
      prisma.class.findMany({
        where: { schoolId },
        orderBy: { className: "asc" },
        include: { sections: true, _count: { select: { studentEnrollments: true } } },
      }),
    );
  }

  async createClass(user: AuthUser, input: unknown) {
    const body = createClassSchema.parse(input);
    await assertSchoolAccess(user, body.schoolId);
    const created = await prisma.class.create({
      data: {
        schoolId: body.schoolId,
        className: body.className,
        classCode: body.classCode.toUpperCase(),
        classDescription: body.classDescription,
      },
    });
    await cacheInvalidate(cacheKeys.classes(body.schoolId));
    return created;
  }

  async createSection(user: AuthUser, input: unknown) {
    const body = createSectionSchema.parse(input);
    const cls = await prisma.class.findUnique({ where: { id: body.classId } });
    if (!cls) throw new AppError("Class not found", 404);
    await assertSchoolAccess(user, cls.schoolId);
    const section = await prisma.section.create({
      data: {
        classId: body.classId,
        sectionName: body.sectionName,
        sectionCode: body.sectionCode.toUpperCase(),
        sectionDescription: body.sectionDescription,
      },
    });
    await cacheInvalidate(cacheKeys.classes(cls.schoolId));
    return section;
  }

  private async invalidateSchoolSessions(schoolId: number) {
    const years = await prisma.academicYear.findMany({
      where: { schoolId },
      select: { id: true },
    });
    await cacheInvalidate(
      cacheKeys.sessions(schoolId),
      ...years.map((y) => cacheKeys.session(y.id)),
      ...years.map((y) => cacheKeys.terms(schoolId, y.id)),
    );
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { organizationId: true } });
    if (school) await invalidateOrgReports(school.organizationId);
  }
}

export const academicsService = new AcademicsService();
