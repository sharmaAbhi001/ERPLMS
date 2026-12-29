import { z } from "zod";
import type { ParentRelationship, StudentEnrollmentStatus } from "../../generated/prisma";
import { AppError, hashPassword, schoolScopeKey } from "../../common";
import { emitDomainEvent } from "../../common/events";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import {
  assertSchoolAccess,
  assertStaffActor,
  assertStudentReadable,
} from "../../common/schoolAccess";
import type { AuthUser } from "../../types/express";
import {
  SCOPES,
  hasWideAccess,
  inScope,
  resolveSectionScope,
} from "../../common/sectionScope";
import { isPortalActor } from "../../common/rbac";
import { feesService } from "../fees/fees.service";
import {
  CACHE_TTL,
  cacheGetOrSet,
  cacheInvalidate,
  cacheKeys,
  invalidateSchoolDashboards,
  invalidateStudentRoster,
} from "../../infrastructure/cache";

const addressDefaults = {
  address: z.string().default(""),
  city: z.string().default(""),
  state: z.string().default(""),
  zipCode: z.string().default(""),
  country: z.string().default(""),
};

const parentInputSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phoneNumber: z.string().min(1),
  password: z.string().min(8).optional(),
  relationship: z.enum(["FATHER", "MOTHER", "GUARDIAN", "OTHER"]),
  isPrimary: z.boolean().optional(),
  ...addressDefaults,
});

export const admitSchema = z.object({
  schoolId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive(),
  rollNumber: z.string().min(1),
    admissionDate: z.coerce.date().optional(),
  termId: z.number().int().positive().optional().nullable(),
  notes: z.string().optional(),
  admissionNumber: z.string().optional(),
  aadhaarLast4: z.string().max(4).optional(),
  bloodGroup: z.string().optional(),
  house: z.string().optional(),
  student: z.object({
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    dateOfBirth: z.coerce.date(),
    gender: z.string().min(1),
    email: z.string().email(),
    password: z.string().min(8),
    phoneNumber: z.string().min(1),
    ...addressDefaults,
  }),
  parents: z.array(parentInputSchema).min(1, "At least one parent/guardian is required"),
});

export const studentCreateSchema = z.object({
  schoolId: z.number().int().positive(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  dateOfBirth: z.coerce.date(),
  gender: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8),
  phoneNumber: z.string().min(1),
  ...addressDefaults,
  fatherName: z.string().default(""),
  motherName: z.string().default(""),
  guardianName: z.string().default(""),
  guardianPhoneNumber: z.string().default(""),
  guardianEmail: z.string().email().or(z.literal("")).default(""),
  guardianAddress: z.string().default(""),
  guardianCity: z.string().default(""),
  guardianState: z.string().default(""),
  guardianZipCode: z.string().default(""),
  guardianCountry: z.string().default(""),
});

export const enrollSchema = z.object({
  schoolId: z.number().int().positive(),
  studentId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive(),
  rollNumber: z.string().min(1),
  admissionDate: z.coerce.date().optional(),
  termId: z.number().int().positive().optional().nullable(),
  notes: z.string().optional(),
});

export const promoteSchema = z.object({
  schoolId: z.number().int().positive(),
  fromAcademicYearId: z.number().int().positive(),
  toAcademicYearId: z.number().int().positive(),
  placements: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        classId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        rollNumber: z.string().min(1),
      }),
    )
    .min(1),
});

export const bulkPromoteSchema = z.object({
  schoolId: z.number().int().positive(),
  fromAcademicYearId: z.number().int().positive(),
  toAcademicYearId: z.number().int().positive(),
  sourceClassId: z.number().int().positive(),
  sourceSectionId: z.number().int().positive().optional(),
  targetClassId: z.number().int().positive(),
  targetSectionId: z.number().int().positive(),
  rollNumberStrategy: z.enum(["keep", "prefix"]).default("keep"),
  rollNumberPrefix: z.string().default(""),
});

export const patchEnrollmentSchema = z.object({
  status: z.enum([
    "ACTIVE",
    "INACTIVE",
    "TRANSFERRED",
    "GRADUATED",
    "EXPELLED",
    "DECEASED",
    "PROMOTED",
  ]),
  notes: z.string().optional(),
});

type AdmitInput = z.infer<typeof admitSchema>;
type ParentInput = z.infer<typeof parentInputSchema>;

function resolvePrimaryParents(parents: ParentInput[]) {
  const primaryCount = parents.filter((p) => p.isPrimary).length;
  if (primaryCount > 1) {
    throw new AppError("Only one primary parent/guardian is allowed", 400);
  }
  return parents.map((p, index) => ({
    ...p,
    isPrimary: primaryCount === 0 ? index === 0 : Boolean(p.isPrimary),
  }));
}

function denormalizedGuardianFields(parents: Array<ParentInput & { isPrimary: boolean }>) {
  const father = parents.find((p) => p.relationship === "FATHER");
  const mother = parents.find((p) => p.relationship === "MOTHER");
  const primary = parents.find((p) => p.isPrimary) ?? parents[0];
  const guardian = primary;

  return {
    fatherName: father ? `${father.firstName} ${father.lastName}`.trim() : "",
    motherName: mother ? `${mother.firstName} ${mother.lastName}`.trim() : "",
    guardianName: guardian ? `${guardian.firstName} ${guardian.lastName}`.trim() : "",
    guardianPhoneNumber: guardian?.phoneNumber ?? "",
    guardianEmail: guardian?.email?.toLowerCase() ?? "",
    guardianAddress: guardian?.address ?? "",
    guardianCity: guardian?.city ?? "",
    guardianState: guardian?.state ?? "",
    guardianZipCode: guardian?.zipCode ?? "",
    guardianCountry: guardian?.country ?? "",
  };
}

const enrollmentInclude = {
  class: true,
  section: true,
  academicYear: true,
} as const;

const studentDetailInclude = {
  enrollments: {
    include: enrollmentInclude,
    orderBy: { admissionDate: "desc" as const },
  },
  parentStudents: {
    include: {
      parent: {
        include: {
          user: { select: { id: true, emailId: true, isActive: true } },
        },
      },
    },
  },
  user: { select: { id: true, emailId: true, isActive: true } },
} as const;

/**
 * Business logic layer for Students.
 */
export class StudentsService {
  async list(user: AuthUser, schoolId: number, academicYearId?: number) {
    assertStaffActor(user);
    await assertSchoolAccess(user, schoolId);
    // Teachers holding only `.assigned` get the same cached roster, filtered down to
    // students enrolled in one of their sections.
    const scope = await resolveSectionScope(user, schoolId, SCOPES.studentsRead, academicYearId);
    const rows = await cacheGetOrSet(
      cacheKeys.students(schoolId, academicYearId),
      CACHE_TTL.students,
      () =>
        prisma.student.findMany({
          where: { schoolId },
          orderBy: { createdAt: "desc" },
          include: {
            enrollments: {
              where: academicYearId ? { academicYearId } : undefined,
              include: enrollmentInclude,
            },
            parentStudents: {
              include: {
                parent: {
                  include: {
                    user: { select: { id: true, emailId: true, isActive: true } },
                  },
                },
              },
            },
            user: { select: { id: true, emailId: true, isActive: true } },
          },
        }),
    );
    if (scope.all) return rows;
    return rows
      .map((st) => ({
        ...st,
        enrollments: st.enrollments.filter((e) =>
          inScope(scope, e.classId, e.sectionId, e.academicYearId),
        ),
      }))
      .filter((st) => st.enrollments.length > 0);
  }

  async get(user: AuthUser, id: number) {
    const student = await prisma.student.findUnique({
      where: { id },
      include: studentDetailInclude,
    });
    if (!student) throw new AppError("Student not found", 404);
    await assertSchoolAccess(user, student.schoolId);
    // Also covers get360, which builds on this. The router already keeps portal
    // accounts out; this makes the record-level rule explicit at the service too.
    if (!isPortalActor(user) && !hasWideAccess(user, SCOPES.studentsRead)) {
      // Teacher path: the student must sit in one of the caller's sections.
      const scope = await resolveSectionScope(user, student.schoolId, SCOPES.studentsRead);
      const reachable = student.enrollments.some((e) =>
        inScope(scope, e.classId, e.sectionId, e.academicYearId),
      );
      if (!reachable) throw new AppError("You can only view students in your classes", 403);
      return student;
    }
    await assertStudentReadable(user, student.schoolId, student.id, [...SCOPES.studentsRead.wide]);
    return student;
  }

  async createProfile(user: AuthUser, body: z.infer<typeof studentCreateSchema>) {
    const school = await assertSchoolAccess(user, body.schoolId);
    const email = body.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { emailId: email } })) {
      throw new AppError("Student email already registered", 409);
    }
    const studentRole = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(body.schoolId, "STUDENT") },
    });
    if (!studentRole) throw new AppError("STUDENT school role missing (recreate school?)", 500);

    const passwordHash = await hashPassword(body.password);
    const { password: _password, ...profile } = body;
    const created = await prisma.$transaction(async (tx) => {
      const studentUser = await tx.user.create({
        data: {
          emailId: email,
          password: passwordHash,
          isVerified: true,
          isActive: true,
          organizationId: school.organizationId,
          schoolId: body.schoolId,
        },
      });
      await tx.userRole.create({ data: { userId: studentUser.id, roleId: studentRole.id } });
      return tx.student.create({
        data: {
          ...profile,
          email,
          userId: studentUser.id,
          guardianEmail: body.guardianEmail || email,
        },
      });
    });
    await invalidateStudentRoster(body.schoolId);
    await invalidateSchoolDashboards({ schoolId: body.schoolId, platform: true });
    return created;
  }

  async admit(user: AuthUser, body: AdmitInput) {
    const school = await assertSchoolAccess(user, body.schoolId);
    const year = await prisma.academicYear.findFirst({
      where: { id: body.academicYearId, schoolId: body.schoolId },
    });
    if (!year) throw new AppError("Academic year not found for this school", 404);

    const cls = await prisma.class.findFirst({
      where: { id: body.classId, schoolId: body.schoolId },
    });
    if (!cls) throw new AppError("Class not found for this school", 404);

    const section = await prisma.section.findFirst({
      where: { id: body.sectionId, classId: body.classId },
    });
    if (!section) throw new AppError("Section not found for this class", 404);

    const parents = resolvePrimaryParents(body.parents);
    const studentEmail = body.student.email.toLowerCase();
    const parentEmails = parents.map((p) => p.email.toLowerCase());

    const allEmails = [studentEmail, ...parentEmails];
    if (new Set(allEmails).size !== allEmails.length) {
      throw new AppError("Student and parent emails must be unique within the request", 400);
    }

    if (await prisma.user.findUnique({ where: { emailId: studentEmail } })) {
      throw new AppError("Student email already registered", 409);
    }

    const studentRole = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(body.schoolId, "STUDENT") },
    });
    if (!studentRole) throw new AppError("STUDENT school role missing (recreate school?)", 500);

    const parentRole = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(body.schoolId, "PARENT") },
    });
    if (!parentRole) throw new AppError("PARENT school role missing (recreate school?)", 500);

    const guardianFields = denormalizedGuardianFields(parents);
    const studentPasswordHash = await hashPassword(body.student.password);

    // Pre-resolve parent create vs link (sibling) and hash passwords outside the TX.
    const parentPlans: Array<
      | { kind: "link"; parentId: number; relationship: ParentRelationship; isPrimary: boolean }
      | {
          kind: "create";
          email: string;
          passwordHash: string;
          relationship: ParentRelationship;
          isPrimary: boolean;
          profile: Omit<ParentInput, "password" | "relationship" | "isPrimary" | "email">;
        }
    > = [];

    for (const p of parents) {
      const email = p.email.toLowerCase();
      const existingParent = await prisma.parent.findFirst({
        where: { schoolId: body.schoolId, email },
      });
      if (existingParent) {
        parentPlans.push({
          kind: "link",
          parentId: existingParent.id,
          relationship: p.relationship as ParentRelationship,
          isPrimary: p.isPrimary,
        });
        continue;
      }

      const existingUser = await prisma.user.findUnique({ where: { emailId: email } });
      if (existingUser) {
        throw new AppError(
          `Email ${email} is already registered and is not a parent in this school`,
          409,
        );
      }
      if (!p.password) {
        throw new AppError(`Password is required for new parent ${email}`, 400);
      }
      parentPlans.push({
        kind: "create",
        email,
        passwordHash: await hashPassword(p.password),
        relationship: p.relationship as ParentRelationship,
        isPrimary: p.isPrimary,
        profile: {
          firstName: p.firstName,
          lastName: p.lastName,
          phoneNumber: p.phoneNumber,
          address: p.address,
          city: p.city,
          state: p.state,
          zipCode: p.zipCode,
          country: p.country,
        },
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      const studentUser = await tx.user.create({
        data: {
          emailId: studentEmail,
          password: studentPasswordHash,
          isVerified: true,
          isActive: true,
          organizationId: school.organizationId,
          schoolId: body.schoolId,
        },
      });
      await tx.userRole.create({
        data: { userId: studentUser.id, roleId: studentRole.id },
      });

      const student = await tx.student.create({
        data: {
          schoolId: body.schoolId,
          userId: studentUser.id,
          firstName: body.student.firstName,
          lastName: body.student.lastName,
          dateOfBirth: body.student.dateOfBirth,
          gender: body.student.gender,
          email: studentEmail,
          phoneNumber: body.student.phoneNumber,
          address: body.student.address,
          city: body.student.city,
          state: body.student.state,
          zipCode: body.student.zipCode,
          country: body.student.country,
          admissionNumber: body.admissionNumber,
          aadhaarLast4: body.aadhaarLast4,
          bloodGroup: body.bloodGroup,
          house: body.house,
          ...guardianFields,
        },
      });

      for (const plan of parentPlans) {
        if (plan.kind === "link") {
          const linkExists = await tx.parentStudent.findUnique({
            where: {
              parentId_studentId: {
                parentId: plan.parentId,
                studentId: student.id,
              },
            },
          });
          if (!linkExists) {
            await tx.parentStudent.create({
              data: {
                parentId: plan.parentId,
                studentId: student.id,
                relationship: plan.relationship,
                isPrimary: plan.isPrimary,
              },
            });
          }
          continue;
        }

        const parentUser = await tx.user.create({
          data: {
            emailId: plan.email,
            password: plan.passwordHash,
            isVerified: true,
            isActive: true,
            organizationId: school.organizationId,
            schoolId: body.schoolId,
          },
        });
        await tx.userRole.create({
          data: { userId: parentUser.id, roleId: parentRole.id },
        });

        const parent = await tx.parent.create({
          data: {
            userId: parentUser.id,
            schoolId: body.schoolId,
            email: plan.email,
            ...plan.profile,
          },
        });

        await tx.parentStudent.create({
          data: {
            parentId: parent.id,
            studentId: student.id,
            relationship: plan.relationship,
            isPrimary: plan.isPrimary,
          },
        });
      }

      await tx.studentEnrollment.create({
        data: {
          schoolId: body.schoolId,
          studentId: student.id,
          academicYearId: body.academicYearId,
          classId: body.classId,
          sectionId: body.sectionId,
          termId: body.termId ?? null,
          rollNumber: body.rollNumber,
          admissionDate: body.admissionDate ?? new Date(),
          notes: body.notes,
          status: "ACTIVE",
        },
      });

      return tx.student.findUniqueOrThrow({
        where: { id: student.id },
        include: studentDetailInclude,
      });
    });

    // Assign class fee structure + dues after admit (outside TX is fine)
    const enrollment = await prisma.studentEnrollment.findFirst({
      where: {
        studentId: created.id,
        academicYearId: body.academicYearId,
      },
      select: { id: true },
    });
    let feesAssigned = true;
    let feeAssignmentError: string | null = null;
    if (enrollment) {
      try {
        await feesService.assignFeesForEnrollment(enrollment.id);
      } catch (err) {
        feesAssigned = false;
        feeAssignmentError = err instanceof Error ? err.message : "Fee assignment failed";
      }
    } else {
      feesAssigned = false;
      feeAssignmentError = "Enrollment missing after admit";
    }

    await emitDomainEvent({
      eventType: "StudentAdmitted",
      organizationId: school.organizationId,
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
      actorId: user.id,
      entityType: "Student",
      entityId: created.id,
    });

    await invalidateStudentRoster(body.schoolId, body.academicYearId);
    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
      organizationId: school.organizationId,
      platform: true,
    });
    await cacheInvalidate(cacheKeys.classes(body.schoolId));
    return { ...created, feesAssigned, feeAssignmentError };
  }

  async get360(user: AuthUser, id: number, academicYearId?: number) {
    const student = await this.get(user, id);
    const enrollment =
      student.enrollments.find((e) => (academicYearId ? e.academicYearId === academicYearId : e.status === "ACTIVE")) ??
      student.enrollments[0];
    if (!enrollment) {
      return { student, fees: [], attendance: [], exams: [], documents: [], timeline: [] };
    }

    const [dues, payments, attendanceRows, results, documents, events, boardResults] =
      await Promise.all([
      prisma.feeDue.findMany({
        where: { studentEnrollmentId: enrollment.id },
        include: { classFeeLine: { select: { label: true } } },
        orderBy: { dueDate: "asc" },
      }),
      prisma.feePayment.findMany({
        where: { studentEnrollmentId: enrollment.id },
        include: {
          allocations: {
            include: {
              feeDue: { include: { classFeeLine: { select: { label: true } } } },
            },
          },
        },
        orderBy: { paidAt: "desc" },
        take: 100,
      }),
      prisma.attendanceRow.findMany({
        where: { studentEnrollmentId: enrollment.id },
        include: { attendanceSession: true },
        orderBy: { id: "desc" },
        take: 40,
      }),
      prisma.examResult.findMany({
        where: {
          submission: { studentEnrollmentId: enrollment.id },
          ...(user.permissions.includes("school.exams.manage") || user.isSuperAdmin
            ? {}
            : { resultStatus: "PUBLISHED" }),
        },
        include: {
          submission: {
            include: { exam: { include: { term: true, class: true } }, examPaper: true },
          },
        },
      }),
      prisma.studentDocument.findMany({ where: { studentId: id }, orderBy: { createdAt: "desc" } }),
      prisma.domainEvent.findMany({
        where: { entityType: "Student", entityId: String(id) },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      // Board marksheets hang off the student, not the enrollment: they outlive any one
      // session and a Class 10 result stays on file while the child is in Class 12.
      prisma.boardResult.findMany({
        where: { studentId: id },
        orderBy: [{ examYear: "desc" }, { boardLevel: "desc" }],
      }),
    ]);

    // Money is a separate permission family: a subject teacher sees the student but
    // not their fees; a class teacher sees fees for their own class only.
    let feesVisible = hasWideAccess(user, SCOPES.feesRead) || isPortalActor(user);
    if (!feesVisible && user.permissions.includes(SCOPES.feesRead.assigned)) {
      const feeScope = await resolveSectionScope(user, student.schoolId, SCOPES.feesRead);
      feesVisible = inScope(feeScope, enrollment.classId, enrollment.sectionId, enrollment.academicYearId);
    }

    const present = attendanceRows.filter((r) => r.status === "PRESENT").length;
    const attendancePct = attendanceRows.length
      ? Math.round((present / attendanceRows.length) * 100)
      : null;

    return {
      student,
      enrollment,
      fees: feesVisible ? { dues, payments } : { dues: [], payments: [], hidden: true },
      attendance: { rows: attendanceRows, percentage: attendancePct },
      exams: results,
      boardResults,
      documents,
      timeline: events,
    };
  }

  async enroll(user: AuthUser, body: z.infer<typeof enrollSchema>) {
    await assertSchoolAccess(user, body.schoolId);

    const student = await prisma.student.findFirst({
      where: { id: body.studentId, schoolId: body.schoolId },
    });
    if (!student) throw new AppError("Student not found", 404);

    const year = await prisma.academicYear.findFirst({
      where: { id: body.academicYearId, schoolId: body.schoolId },
    });
    if (!year) throw new AppError("Academic year not found for this school", 404);

    const cls = await prisma.class.findFirst({
      where: { id: body.classId, schoolId: body.schoolId },
    });
    if (!cls) throw new AppError("Class not found for this school", 404);

    const section = await prisma.section.findFirst({
      where: { id: body.sectionId, classId: body.classId },
    });
    if (!section) throw new AppError("Section not found for this class", 404);

    const existing = await prisma.studentEnrollment.findUnique({
      where: {
        studentId_academicYearId: {
          studentId: body.studentId,
          academicYearId: body.academicYearId,
        },
      },
    });
    if (existing) {
      throw new AppError("Student already has an enrollment for this academic year", 409);
    }

    const enrollment = await prisma.studentEnrollment.create({
      data: {
        schoolId: body.schoolId,
        studentId: body.studentId,
        academicYearId: body.academicYearId,
        classId: body.classId,
        sectionId: body.sectionId,
        termId: body.termId ?? null,
        rollNumber: body.rollNumber,
        admissionDate: body.admissionDate ?? new Date(),
        notes: body.notes,
        status: "ACTIVE",
      },
      include: enrollmentInclude,
    });

    try {
      await feesService.assignFeesForEnrollment(enrollment.id);
    } catch (err) {
      console.error("Fee assignment failed after enroll", err);
    }

    await invalidateStudentRoster(body.schoolId, body.academicYearId);
    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
    });
    await cacheInvalidate(cacheKeys.classes(body.schoolId));
    return enrollment;
  }

  async promote(user: AuthUser, body: z.infer<typeof promoteSchema>) {
    await assertSchoolAccess(user, body.schoolId);
    if (body.fromAcademicYearId === body.toAcademicYearId) {
      throw new AppError("Source and target academic years must differ", 400);
    }

    const years = await prisma.academicYear.findMany({
      where: {
        schoolId: body.schoolId,
        id: { in: [body.fromAcademicYearId, body.toAcademicYearId] },
      },
    });
    if (years.length !== 2) {
      throw new AppError("Academic years must belong to this school", 404);
    }

    const results = await prisma.$transaction(async (tx) => {
      const promoted = [];
      for (const placement of body.placements) {
        const source = await tx.studentEnrollment.findFirst({
          where: {
            schoolId: body.schoolId,
            studentId: placement.studentId,
            academicYearId: body.fromAcademicYearId,
            status: "ACTIVE",
          },
        });
        if (!source) {
          throw new AppError(
            `No ACTIVE enrollment for student ${placement.studentId} in source year`,
            400,
          );
        }

        const already = await tx.studentEnrollment.findUnique({
          where: {
            studentId_academicYearId: {
              studentId: placement.studentId,
              academicYearId: body.toAcademicYearId,
            },
          },
        });
        if (already) {
          throw new AppError(
            `Student ${placement.studentId} already enrolled in target year`,
            409,
          );
        }

        const cls = await tx.class.findFirst({
          where: { id: placement.classId, schoolId: body.schoolId },
        });
        if (!cls) {
          throw new AppError(`Class ${placement.classId} not found for this school`, 404);
        }
        const section = await tx.section.findFirst({
          where: { id: placement.sectionId, classId: placement.classId },
        });
        if (!section) {
          throw new AppError(`Section ${placement.sectionId} not found for this class`, 404);
        }

        await tx.studentEnrollment.update({
          where: { id: source.id },
          data: { status: "PROMOTED" },
        });

        const next = await tx.studentEnrollment.create({
          data: {
            schoolId: body.schoolId,
            studentId: placement.studentId,
            academicYearId: body.toAcademicYearId,
            classId: placement.classId,
            sectionId: placement.sectionId,
            rollNumber: placement.rollNumber,
            admissionDate: new Date(),
            status: "ACTIVE",
            notes: `Promoted from enrollment #${source.id}`,
          },
          include: enrollmentInclude,
        });
        promoted.push(next);
      }
      return promoted;
    });

    for (const e of results) {
      try {
        await feesService.assignFeesForEnrollment(e.id);
      } catch {
        // best-effort
      }
    }

    await invalidateStudentRoster(body.schoolId, body.fromAcademicYearId);
    await invalidateStudentRoster(body.schoolId, body.toAcademicYearId);
    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.toAcademicYearId,
    });
    await invalidateSchoolDashboards({
      schoolId: body.schoolId,
      academicYearId: body.fromAcademicYearId,
    });
    await cacheInvalidate(cacheKeys.classes(body.schoolId));
    return results;
  }

  async bulkPromote(user: AuthUser, body: z.infer<typeof bulkPromoteSchema>) {
    await assertSchoolAccess(user, body.schoolId);

    const sources = await prisma.studentEnrollment.findMany({
      where: {
        schoolId: body.schoolId,
        academicYearId: body.fromAcademicYearId,
        classId: body.sourceClassId,
        sectionId: body.sourceSectionId,
        status: "ACTIVE",
      },
    });

    if (!sources.length) {
      throw new AppError("No ACTIVE enrollments match the source class/section", 404);
    }

    const placements = sources.map((s) => ({
      studentId: s.studentId,
      classId: body.targetClassId,
      sectionId: body.targetSectionId,
      rollNumber:
        body.rollNumberStrategy === "prefix"
          ? `${body.rollNumberPrefix}${s.rollNumber}`
          : s.rollNumber,
    }));

    return this.promote(user, {
      schoolId: body.schoolId,
      fromAcademicYearId: body.fromAcademicYearId,
      toAcademicYearId: body.toAcademicYearId,
      placements,
    });
  }

  async patchEnrollment(
    user: AuthUser,
    enrollmentId: number,
    body: z.infer<typeof patchEnrollmentSchema>,
  ) {
    const enrollment = await prisma.studentEnrollment.findUnique({
      where: { id: enrollmentId },
    });
    if (!enrollment) throw new AppError("Enrollment not found", 404);
    await assertSchoolAccess(user, enrollment.schoolId);

    const updated = await prisma.studentEnrollment.update({
      where: { id: enrollmentId },
      data: {
        status: body.status as StudentEnrollmentStatus,
        notes: body.notes ?? enrollment.notes,
      },
      include: enrollmentInclude,
    });
    await invalidateStudentRoster(enrollment.schoolId, enrollment.academicYearId);
    await invalidateSchoolDashboards({
      schoolId: enrollment.schoolId,
      academicYearId: enrollment.academicYearId,
    });
    return updated;
  }
}

export const studentsService = new StudentsService();
