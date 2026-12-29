import { z } from "zod";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { hashPassword } from "../../common/password";
import { writeAuditLog } from "../../common/audit";
import { assertOrgAccess, getUserOrgId } from "../../common/tenant";
import { canAssignSchoolAdmin, findAssignableRole, seedOrganizationRoles } from "../../common/rbac";
import { activateOrgPlan } from "../../common/entitlements";
import { billingService } from "../billing/billing.service";
import { assertCanCollect } from "../billing/platform-account";
import { sessionStore } from "../auth/session.store";
import type { AuthUser } from "../../types/express";
import type { Prisma } from "../../generated/prisma";

const slugSchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase alphanumeric with hyphens");

export const createOrgOwnerSchema = z.object({
  owner: z.object({
    email: z.string().email(),
    password: z.string().min(8),
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    phoneNumber: z.string().min(5),
    designation: z.string().min(1),
    address: z.string().min(1),
    city: z.string().min(1),
    state: z.string().min(1),
    zipCode: z.string().min(1),
    country: z.string().min(1),
  }),
  organization: z.object({
    name: z.string().min(1),
    displayName: z.string().optional(),
    slug: slugSchema,
    phoneNumber: z.string().optional(),
    email: z
      .union([z.string().email("Invalid organization email"), z.literal("")])
      .optional()
      .transform((v) => (v === "" ? undefined : v)),
    website: z
      .union([
        z.string().url("Website must be a valid URL (include https://)"),
        z.literal(""),
      ])
      .optional()
      .transform((v) => (v === "" ? undefined : v)),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    zipCode: z.string().optional(),
    country: z.string().optional(),
    logoUrl: z.string().optional(),
    primaryColor: z.string().optional(),
    secondaryColor: z.string().optional(),
  }),
  planCode: z.enum(["BASIC", "STANDARD", "PROFESSIONAL", "ENTERPRISE"]).default("STANDARD"),
  billingMode: z.enum(["COMPLIMENTARY", "COLLECT"]).default("COMPLIMENTARY"),
  amount: z.number().nonnegative().optional(),
  durationDays: z.number().int().positive().optional(),
});

const createStaffSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phoneNumber: z.string().min(5),
  designation: z.string().min(1),
  address: z.string().default(""),
  city: z.string().default(""),
  state: z.string().default(""),
  zipCode: z.string().default(""),
  country: z.string().default(""),
  roleCode: z.enum([
    "ORG_STAFF",
    "ORG_ADMIN",
    "SCHOOL_ADMIN",
    "ACADEMIC_COORDINATOR",
    "STAFF",
    "TEACHER",
    "ACCOUNTANT",
    "HR_MANAGER",
    "RECEPTIONIST",
    "LIBRARIAN",
  ]),
  schoolId: z.number().int().positive().optional().nullable(),
});

const ORG_ONLY_ROLES = new Set(["ORG_STAFF", "ORG_ADMIN", "ORG_OWNER"]);
const SCHOOL_ONLY_ROLES = new Set([
  "SCHOOL_ADMIN",
  "ACADEMIC_COORDINATOR",
  "TEACHER",
  "ACCOUNTANT",
  "HR_MANAGER",
  "RECEPTIONIST",
  "LIBRARIAN",
  "STAFF",
  "STUDENT",
  "PARENT",
]);

export class OrganizationsService {
  async listForSuperAdmin() {
    const orgs = await prisma.organization.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        members: {
          where: { membershipType: "OWNER" },
          include: {
            user: {
              omit: { password: true },
              include: { schoolCreatorProfile: true },
            },
          },
        },
        _count: { select: { schools: true, members: true } },
        orgSubscriptions: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { plan: { select: { id: true, planCode: true, planName: true, planPrice: true } } },
        },
        billingInvoices: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            invoiceNumber: true,
            amount: true,
            status: true,
            paidAt: true,
            dueAt: true,
          },
        },
      },
    });

    const orgIds = orgs.map((o) => o.id);
    const [userGroups, activeGroups, signedInRows] = await Promise.all([
      prisma.user.groupBy({
        by: ["organizationId"],
        where: { organizationId: { in: orgIds } },
        _count: { _all: true },
      }),
      prisma.user.groupBy({
        by: ["organizationId"],
        where: { organizationId: { in: orgIds }, isActive: true },
        _count: { _all: true },
      }),
      prisma.session.findMany({
        where: {
          isRevoked: false,
          expiresAt: { gt: new Date() },
          user: { organizationId: { in: orgIds } },
        },
        select: { user: { select: { organizationId: true } } },
        distinct: ["userId"],
      }),
    ]);

    const userCountByOrg = new Map(userGroups.map((g) => [g.organizationId, g._count._all]));
    const activeCountByOrg = new Map(activeGroups.map((g) => [g.organizationId, g._count._all]));
    const signedInByOrg = new Map<number, number>();
    for (const row of signedInRows) {
      const oid = row.user.organizationId;
      if (oid == null) continue;
      signedInByOrg.set(oid, (signedInByOrg.get(oid) ?? 0) + 1);
    }

    return orgs.map((org) => {
      const sub = org.orgSubscriptions[0] ?? null;
      const invoice = org.billingInvoices[0] ?? null;
      return {
        ...org,
        userCount: userCountByOrg.get(org.id) ?? 0,
        activeUserCount: activeCountByOrg.get(org.id) ?? 0,
        signedInNow: signedInByOrg.get(org.id) ?? 0,
        currentPlan: sub
          ? {
              planCode: sub.plan.planCode,
              planName: sub.plan.planName,
              planPrice: sub.plan.planPrice,
              expiresAt: sub.expiresAt,
              status: sub.status,
            }
          : null,
        billing: invoice
          ? {
              invoiceNumber: invoice.invoiceNumber,
              amount: invoice.amount,
              status: invoice.status,
              paidAt: invoice.paidAt,
              dueAt: invoice.dueAt,
            }
          : null,
      };
    });
  }

  async getPublicBySlug(slug: string) {
    const org = await prisma.organization.findUnique({
      where: { slug: slug.toLowerCase() },
      select: {
        id: true,
        name: true,
        displayName: true,
        slug: true,
        status: true,
        logoUrl: true,
        primaryColor: true,
        secondaryColor: true,
      },
    });
    if (!org || org.status !== "ACTIVE") {
      throw new AppError("Organization not found", 404);
    }
    return org;
  }

  async createOrgOwner(actor: AuthUser, input: unknown) {
    const body = createOrgOwnerSchema.parse(input);
    const email = body.owner.email.toLowerCase();
    const slug = body.organization.slug.toLowerCase();

    const existingUser = await prisma.user.findUnique({ where: { emailId: email } });
    if (existingUser) throw new AppError("Email already registered", 409);
    const existingSlug = await prisma.organization.findUnique({ where: { slug } });
    if (existingSlug) throw new AppError("Organization slug already taken", 409);

    if (body.billingMode === "COLLECT") await assertCanCollect();

    // Checked before anything is saved, so a missing plan cannot leave a half-made organization.
    const plan = await prisma.plan.findUnique({ where: { planCode: body.planCode } });
    if (!plan || plan.isDeleted) throw new AppError(`Plan ${body.planCode} not found`, 500);

    const passwordHash = await hashPassword(body.owner.password);

    const result = await prisma.$transaction(
      async (tx) => {
        const organization = await tx.organization.create({
          data: {
            name: body.organization.name,
            displayName: body.organization.displayName ?? body.organization.name,
            slug,
            phoneNumber: body.organization.phoneNumber,
            email: body.organization.email,
            website: body.organization.website || null,
            address: body.organization.address,
            city: body.organization.city,
            state: body.organization.state,
            zipCode: body.organization.zipCode,
            country: body.organization.country,
            logoUrl: body.organization.logoUrl,
            primaryColor: body.organization.primaryColor,
            secondaryColor: body.organization.secondaryColor,
            createdByUserId: actor.id,
          },
        });

        const roles = await seedOrganizationRoles(tx, organization.id);
        const ownerRole = roles.ORG_OWNER;
        if (!ownerRole) throw new AppError("Failed to seed ORG_OWNER role", 500);

        const user = await tx.user.create({
          data: {
            emailId: email,
            password: passwordHash,
            isVerified: true,
            isActive: true,
            organizationId: organization.id,
          },
        });

        await tx.schoolCreatorProfile.create({
          data: {
            userId: user.id,
            firstName: body.owner.firstName,
            lastName: body.owner.lastName,
            phoneNumber: body.owner.phoneNumber,
            designation: body.owner.designation,
            address: body.owner.address,
            city: body.owner.city,
            state: body.owner.state,
            zipCode: body.owner.zipCode,
            country: body.owner.country,
          },
        });

        await tx.organizationMember.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            membershipType: "OWNER",
          },
        });

        await tx.userRole.create({
          data: { userId: user.id, roleId: ownerRole.id },
        });

        return { organization, user };
      },
      {
        // Neon pooler + multi-step RBAC seed needs a longer interactive TX window
        maxWait: 15_000,
        timeout: 60_000,
      },
    );

    await writeAuditLog({
      action: "ORG_OWNER_CREATED",
      entityType: "Organization",
      entityId: result.organization.id,
      userId: actor.id,
      organizationId: result.organization.id,
      metadata: { ownerEmail: email, slug, planCode: body.planCode, billingMode: body.billingMode },
    });

    const amount =
      body.amount ??
      (body.billingMode === "COMPLIMENTARY" ? 0 : Number(plan.planPrice));

    const billing = await billingService.issueInvoice(actor, {
      organizationId: result.organization.id,
      planId: plan.id,
      amount,
      durationDays: body.durationDays ?? plan.durationInDays,
      billingName: `${body.owner.firstName} ${body.owner.lastName}`.trim(),
      billingPhone: body.owner.phoneNumber,
      billingEmail: email,
      complimentary: body.billingMode === "COMPLIMENTARY",
      notes:
        body.billingMode === "COMPLIMENTARY"
          ? "Complimentary plan on org create"
          : "Collect payment on org create",
    });

    if (body.billingMode === "COMPLIMENTARY") {
      // issueInvoice already activated for complimentary
    } else if (amount <= 0) {
      await activateOrgPlan({
        organizationId: result.organization.id,
        planId: plan.id,
        durationDays: body.durationDays ?? plan.durationInDays,
      });
    }

    const waText = billing.paymentLink
      ? `ERPLMS: Your organization "${result.organization.name}" is ready. Plan: ${plan.planName}. Invoice ${billing.invoice.invoiceNumber} · ₹${Number(billing.invoice.amount).toLocaleString("en-IN")}. Pay securely: ${billing.paymentLink.url}`
      : null;

    const { password: _password, ...safeUser } = result.user;
    return {
      organization: result.organization,
      user: safeUser,
      plan: { planCode: plan.planCode, planName: plan.planName },
      billing: {
        invoice: billing.invoice,
        paymentLink: billing.paymentLink,
        whatsappUrl: billing.paymentLink
          ? billingService.whatsappShareUrl(body.owner.phoneNumber, waText ?? "")
          : null,
      },
    };
  }

  async setStatus(actor: AuthUser, id: number, status: "ACTIVE" | "SUSPENDED") {
    const org = await prisma.organization.update({
      where: { id },
      data: { status },
    });
    await writeAuditLog({
      action: status === "SUSPENDED" ? "ORG_SUSPENDED" : "ORG_ACTIVATED",
      entityType: "Organization",
      entityId: id,
      userId: actor.id,
      organizationId: id,
    });
    return org;
  }

  async getMine(user: AuthUser) {
    const orgId = user.isSuperAdmin ? user.organizationId : getUserOrgId(user);
    if (!orgId) throw new AppError("Organization not found", 404);
    return prisma.organization.findUnique({
      where: { id: orgId },
      include: { _count: { select: { schools: true, members: true } } },
    });
  }

  async listMembers(user: AuthUser) {
    const orgId = getUserOrgId(user);
    return prisma.organizationMember.findMany({
      where: {
        organizationId: orgId,
        ...(user.schoolId ? { schoolId: user.schoolId } : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            emailId: true,
            isActive: true,
            schoolId: true,
            schoolCreatorProfile: true,
            staff: true,
            roles: { include: { role: true } },
            createdAt: true,
          },
        },
        school: { select: { id: true, schoolName: true, schoolCode: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async createStaff(user: AuthUser, input: unknown) {
    const orgId = getUserOrgId(user);
    const body = createStaffSchema.parse(input);
    const email = body.email.toLowerCase();

    if (SCHOOL_ONLY_ROLES.has(body.roleCode) && !body.schoolId) {
      throw new AppError("schoolId is required for school-scoped roles", 400);
    }
    if (ORG_ONLY_ROLES.has(body.roleCode) && body.schoolId) {
      throw new AppError("Org-level roles cannot be bound to a school", 400);
    }
    if (user.schoolId && body.schoolId && user.schoolId !== body.schoolId) {
      throw new AppError("Cannot create staff for another school", 403);
    }
    if (user.schoolId && !body.schoolId) {
      throw new AppError("School users cannot create org-wide staff", 403);
    }

    const existing = await prisma.user.findUnique({ where: { emailId: email } });
    if (existing) throw new AppError("Email already registered", 409);

    if (body.schoolId) {
      const school = await prisma.school.findFirst({
        where: { id: body.schoolId, organizationId: orgId },
      });
      if (!school) throw new AppError("School not found in organization", 404);
    }

    const role = await findAssignableRole(prisma, {
      organizationId: orgId,
      schoolId: body.schoolId ?? null,
      roleCode: body.roleCode,
    });
    if (!role || role.isSystem) {
      throw new AppError("Assignable role not found for this scope (create school first?)", 404);
    }

    const passwordHash = await hashPassword(body.password);

    const created = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          emailId: email,
          password: passwordHash,
          isVerified: true,
          isActive: true,
          organizationId: orgId,
          schoolId: body.schoolId ?? null,
        },
      });

      await tx.organizationMember.create({
        data: {
          organizationId: orgId,
          userId: newUser.id,
          membershipType: "STAFF",
          schoolId: body.schoolId ?? null,
        },
      });

      await tx.userRole.create({
        data: { userId: newUser.id, roleId: role.id },
      });

      await tx.staff.create({
        data: {
          userId: newUser.id,
          firstName: body.firstName,
          lastName: body.lastName,
          email,
          phoneNumber: body.phoneNumber,
          designation: body.designation,
          address: body.address,
          city: body.city,
          state: body.state,
          zipCode: body.zipCode,
          country: body.country,
          schoolId: body.schoolId ?? null,
        },
      });

      if (body.roleCode === "TEACHER" && body.schoolId) {
        await tx.teacher.create({
          data: {
            userId: newUser.id,
            firstName: body.firstName,
            lastName: body.lastName,
            email,
            phoneNumber: body.phoneNumber,
            address: body.address,
            city: body.city,
            state: body.state,
            zipCode: body.zipCode,
            country: body.country,
            designation: body.designation,
            schoolId: body.schoolId,
          },
        });
      }

      const { password: _password, ...safeUser } = newUser;
      return safeUser;
    });

    await writeAuditLog({
      action: "ORG_STAFF_CREATED",
      entityType: "User",
      entityId: created.id,
      userId: user.id,
      organizationId: orgId,
      metadata: { email, roleCode: body.roleCode, schoolId: body.schoolId },
    });

    return created;
  }

  async assignRole(user: AuthUser, memberUserId: number, roleCode: string) {
    const orgId = getUserOrgId(user);
    assertOrgAccess(user, orgId);

    const member = await prisma.organizationMember.findFirst({
      where: { organizationId: orgId, userId: memberUserId },
      include: { user: true },
    });
    if (!member) throw new AppError("Member not found", 404);
    if (member.membershipType === "OWNER") {
      throw new AppError("Cannot change owner role assignment", 400);
    }
    if (roleCode === "ORG_OWNER" || roleCode === "SUPER_ADMIN") {
      throw new AppError("Privileged roles cannot be assigned this way", 403);
    }
    if (roleCode === "SCHOOL_ADMIN" && !canAssignSchoolAdmin(user)) {
      throw new AppError("Only org owners or school admins can assign SCHOOL_ADMIN", 403);
    }

    const schoolId = member.user.schoolId ?? member.schoolId;
    if (schoolId) {
      if (!SCHOOL_ONLY_ROLES.has(roleCode)) {
        throw new AppError("School-scoped users only accept school roles", 400);
      }
    } else if (SCHOOL_ONLY_ROLES.has(roleCode)) {
      throw new AppError("Assign school roles only after binding a school", 400);
    }

    const role = await findAssignableRole(prisma, {
      organizationId: orgId,
      schoolId: schoolId ?? null,
      roleCode,
    });
    if (!role || role.isSystem) {
      throw new AppError("Role not found for user scope", 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({
        where: {
          userId: memberUserId,
          role: { roleCode: { notIn: ["ORG_OWNER", "SUPER_ADMIN"] } },
        },
      });
      await tx.userRole.create({
        data: { userId: memberUserId, roleId: role.id },
      });
    });

    await writeAuditLog({
      action: "ORG_STAFF_ROLE_ASSIGNED",
      entityType: "User",
      entityId: memberUserId,
      userId: user.id,
      organizationId: orgId,
      metadata: { roleCode, roleId: role.id },
    });

    return { ok: true, roleCode, roleId: role.id };
  }

  private orgUserScope(user: AuthUser) {
    const orgId = getUserOrgId(user);
    assertOrgAccess(user, orgId);
    return {
      orgId,
      schoolId: user.schoolId ?? null,
    };
  }

  async listUsers(
    user: AuthUser,
    query: {
      page?: number;
      pageSize?: number;
      q?: string;
      role?: string;
      kind?: "staff";
      schoolId?: number;
      status?: "active" | "inactive" | "all";
    },
  ) {
    const { orgId, schoolId: actorSchoolId } = this.orgUserScope(user);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
    const status = query.status ?? "all";
    const schoolFilter = actorSchoolId ?? query.schoolId ?? undefined;

    const where: Prisma.UserWhereInput = {
      organizationId: orgId,
      ...(schoolFilter ? { schoolId: schoolFilter } : {}),
      ...(status === "active" ? { isActive: true } : {}),
      ...(status === "inactive" ? { isActive: false } : {}),
      ...(query.role
        ? { roles: { some: { role: { roleCode: query.role } } } }
        : {}),
      ...(query.kind === "staff" ? { student: null, parent: null } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { emailId: { contains: query.q.trim(), mode: "insensitive" } },
              {
                staff: {
                  OR: [
                    { firstName: { contains: query.q.trim(), mode: "insensitive" } },
                    { lastName: { contains: query.q.trim(), mode: "insensitive" } },
                  ],
                },
              },
              {
                student: {
                  OR: [
                    { firstName: { contains: query.q.trim(), mode: "insensitive" } },
                    { lastName: { contains: query.q.trim(), mode: "insensitive" } },
                  ],
                },
              },
              {
                teacher: {
                  OR: [
                    { firstName: { contains: query.q.trim(), mode: "insensitive" } },
                    { lastName: { contains: query.q.trim(), mode: "insensitive" } },
                  ],
                },
              },
              {
                parent: {
                  OR: [
                    { firstName: { contains: query.q.trim(), mode: "insensitive" } },
                    { lastName: { contains: query.q.trim(), mode: "insensitive" } },
                  ],
                },
              },
              {
                schoolCreatorProfile: {
                  OR: [
                    { firstName: { contains: query.q.trim(), mode: "insensitive" } },
                    { lastName: { contains: query.q.trim(), mode: "insensitive" } },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          emailId: true,
          isActive: true,
          schoolId: true,
          createdAt: true,
          school: { select: { id: true, schoolName: true } },
          roles: { include: { role: { select: { roleCode: true, roleName: true } } } },
          staff: { select: { firstName: true, lastName: true, designation: true } },
          student: { select: { firstName: true, lastName: true } },
          teacher: { select: { firstName: true, lastName: true } },
          parent: { select: { firstName: true, lastName: true } },
          schoolCreatorProfile: { select: { firstName: true, lastName: true } },
          memberships: {
            where: { organizationId: orgId },
            select: { membershipType: true },
          },
        },
      }),
    ]);

    const userIds = users.map((u) => u.id);
    const [lastLogins, liveSessions] = await Promise.all([
      userIds.length
        ? prisma.loginAttempt.findMany({
            where: { userId: { in: userIds }, success: true },
            orderBy: { createdAt: "desc" },
            distinct: ["userId"],
            select: { userId: true, createdAt: true },
          })
        : [],
      userIds.length
        ? prisma.session.findMany({
            where: {
              userId: { in: userIds },
              isRevoked: false,
              expiresAt: { gt: new Date() },
            },
            distinct: ["userId"],
            select: { userId: true },
          })
        : [],
    ]);

    const lastLoginMap = new Map(
      lastLogins.filter((l) => l.userId != null).map((l) => [l.userId!, l.createdAt]),
    );
    const signedInSet = new Set(liveSessions.map((s) => s.userId));

    const items = users.map((u) => {
      const name =
        (u.schoolCreatorProfile
          ? `${u.schoolCreatorProfile.firstName} ${u.schoolCreatorProfile.lastName}`
          : null) ||
        (u.staff ? `${u.staff.firstName} ${u.staff.lastName}` : null) ||
        (u.teacher ? `${u.teacher.firstName} ${u.teacher.lastName}` : null) ||
        (u.student ? `${u.student.firstName} ${u.student.lastName}` : null) ||
        (u.parent ? `${u.parent.firstName} ${u.parent.lastName}` : null) ||
        u.emailId;
      return {
        id: u.id,
        emailId: u.emailId,
        name: name.trim(),
        isActive: u.isActive,
        schoolId: u.schoolId,
        school: u.school,
        roleCodes: u.roles.map((r) => r.role.roleCode),
        roleNames: u.roles.map((r) => r.role.roleName),
        membershipType: u.memberships[0]?.membershipType ?? null,
        lastLoginAt: lastLoginMap.get(u.id) ?? null,
        signedIn: signedInSet.has(u.id),
        createdAt: u.createdAt,
      };
    });

    return { items, total, page, pageSize };
  }

  async userStats(user: AuthUser) {
    const { orgId, schoolId } = this.orgUserScope(user);
    const base: Prisma.UserWhereInput = {
      organizationId: orgId,
      ...(schoolId ? { schoolId } : {}),
    };

    const [totalUsers, activeUsers, inactiveUsers, everLoggedInRows, signedInRows] =
      await Promise.all([
        prisma.user.count({ where: base }),
        prisma.user.count({ where: { ...base, isActive: true } }),
        prisma.user.count({ where: { ...base, isActive: false } }),
        prisma.loginAttempt.findMany({
          where: {
            success: true,
            user: base,
          },
          distinct: ["userId"],
          select: { userId: true },
        }),
        prisma.session.findMany({
          where: {
            isRevoked: false,
            expiresAt: { gt: new Date() },
            user: base,
          },
          distinct: ["userId"],
          select: { userId: true },
        }),
      ]);

    return {
      totalUsers,
      activeUsers,
      inactiveUsers,
      everLoggedIn: everLoggedInRows.filter((r) => r.userId != null).length,
      signedInNow: signedInRows.length,
    };
  }

  async deactivateUser(actor: AuthUser, userId: number) {
    const { orgId, schoolId } = this.orgUserScope(actor);
    if (actor.id === userId) throw new AppError("Cannot deactivate yourself", 400);

    const target = await prisma.user.findFirst({
      where: {
        id: userId,
        organizationId: orgId,
        ...(schoolId ? { schoolId } : {}),
      },
      include: {
        memberships: { where: { organizationId: orgId } },
        roles: { include: { role: true } },
      },
    });
    if (!target) throw new AppError("User not found", 404);
    if (target.memberships.some((m) => m.membershipType === "OWNER")) {
      throw new AppError("Cannot deactivate organization owner", 400);
    }
    if (target.roles.some((r) => r.role.roleCode === "ORG_OWNER" || r.role.roleCode === "SUPER_ADMIN")) {
      throw new AppError("Cannot deactivate privileged users", 403);
    }
    if (!actor.permissions.includes("org.staff.manage") && !actor.permissions.includes("school.staff.manage") && !actor.isSuperAdmin) {
      throw new AppError("Permission denied", 403);
    }

    await prisma.user.update({ where: { id: userId }, data: { isActive: false } });
    await sessionStore.revokeAllUserSessions(userId);
    await writeAuditLog({
      action: "ORG_USER_DEACTIVATED",
      entityType: "User",
      entityId: userId,
      userId: actor.id,
      organizationId: orgId,
      metadata: { email: target.emailId },
    });
    return { ok: true, isActive: false };
  }

  async reactivateUser(actor: AuthUser, userId: number) {
    const { orgId, schoolId } = this.orgUserScope(actor);
    const target = await prisma.user.findFirst({
      where: {
        id: userId,
        organizationId: orgId,
        ...(schoolId ? { schoolId } : {}),
      },
    });
    if (!target) throw new AppError("User not found", 404);
    if (!actor.permissions.includes("org.staff.manage") && !actor.permissions.includes("school.staff.manage") && !actor.isSuperAdmin) {
      throw new AppError("Permission denied", 403);
    }

    await prisma.user.update({ where: { id: userId }, data: { isActive: true } });
    await writeAuditLog({
      action: "ORG_USER_REACTIVATED",
      entityType: "User",
      entityId: userId,
      userId: actor.id,
      organizationId: orgId,
      metadata: { email: target.emailId },
    });
    return { ok: true, isActive: true };
  }
}

export const organizationsService = new OrganizationsService();
