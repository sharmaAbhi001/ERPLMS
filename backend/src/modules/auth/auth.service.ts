import { z } from "zod";
import { randomUUID } from "crypto";
import { AppError } from "../../common/AppError";
import { writeAuditLog } from "../../common/audit";
import {
  decodeAccessTokenIgnoreExp,
  hashToken,
  parseDurationToMs,
  signAccessToken,
  signRefreshToken,
  tokensEqual,
  verifyRefreshToken,
  type AccessTokenPayload,
} from "../../common/jwt";
import { verifyPassword, hashPassword } from "../../common/password";
import { resolveAccessLevel } from "../../common/rbac";
import { config } from "../../config";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { mailService, passwordResetOtpMail } from "../../infrastructure/mail";
import { authRepository } from "./auth.repository";
import { OTP_TYPES } from "./otp.repository";
import { otpService } from "./otp.service";
import { REFRESH_GRACE_MS, sessionStore, type SessionRecord } from "./session.store";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  orgSlug: z.string().optional(),
});

const contextSchema = z.object({
  academicYearId: z.number().int().positive().nullable().optional(),
  schoolId: z.number().int().positive().nullable().optional(),
});

const updateMeSchema = z.object({
  themePreference: z.enum(["light", "dark", "system"]),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

const verifyResetOtpSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().min(4).max(8),
});

/** Same rules the reset screen enforces: length, plus a letter and a digit. */
const newPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128)
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/\d/, "Password must contain a number");

const resetPasswordSchema = z
  .object({
    resetToken: z.string().min(10).optional(),
    email: z.string().trim().email().optional(),
    otp: z.string().trim().min(4).max(8).optional(),
    newPassword: newPasswordSchema,
  })
  .refine((v) => Boolean(v.resetToken) || Boolean(v.email && v.otp), {
    message: "Provide either resetToken, or email and otp",
    path: ["resetToken"],
  });

/** j***n@example.com — enough to confirm the right inbox, not enough to enumerate. */
function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const visible = local.length <= 2 ? local.slice(0, 1) : `${local[0]}***${local[local.length - 1]}`;
  return `${visible}@${domain}`;
}

function pickMembership(
  user: NonNullable<Awaited<ReturnType<typeof authRepository.findUserById>>>,
  organizationId?: number | null,
) {
  if (organizationId) {
    return user.memberships.find((m) => m.organizationId === organizationId) ?? user.memberships[0] ?? null;
  }
  return user.memberships[0] ?? null;
}

/**
 * The organization/school a user actually belongs to, using the same precedence as
 * the access token: the membership row first, the denormalised User columns second.
 * Anything that authorizes a tenant boundary must read it through here so it can
 * never disagree with the claims the token carries.
 */
function resolveUserTenancy(
  user: NonNullable<Awaited<ReturnType<typeof authRepository.findUserById>>>,
  membership?: NonNullable<
    Awaited<ReturnType<typeof authRepository.findUserById>>
  >["memberships"][number] | null,
): { organizationId: number | null; schoolId: number | null } {
  const m = membership ?? user.memberships[0] ?? null;
  return {
    organizationId: m?.organizationId ?? user.organizationId ?? null,
    schoolId: m?.schoolId ?? user.schoolId ?? null,
  };
}

function buildAuthPayload(
  user: NonNullable<Awaited<ReturnType<typeof authRepository.findUserById>>>,
  academicYearId: number | null = null,
  schoolIdOverride?: number | null,
  membershipOverride?: NonNullable<
    Awaited<ReturnType<typeof authRepository.findUserById>>
  >["memberships"][number] | null,
) {
  const roleCodes = user.roles.map((ur) => ur.role.roleCode);
  const permissions = Array.from(
    new Set(
      user.roles.flatMap((ur) =>
        ur.role.rolePermissions
          .filter((rp) => rp.permission.isActive && !rp.permission.isDeleted)
          .map((rp) => rp.permission.permissionCode),
      ),
    ),
  );

  const membership = membershipOverride ?? user.memberships[0] ?? null;
  const tenancy = resolveUserTenancy(user, membership);
  const organizationId = tenancy.organizationId;
  const schoolId =
    schoolIdOverride !== undefined ? schoolIdOverride : tenancy.schoolId;
  const isSuperAdmin = roleCodes.includes("SUPER_ADMIN");

  const accessLevel = resolveAccessLevel({
    roleCodes,
    schoolId: isSuperAdmin ? null : schoolId,
    academicYearId: academicYearId ?? null,
  });

  const payload: AccessTokenPayload = {
    sub: user.id,
    emailId: user.emailId,
    accessLevel: isSuperAdmin ? "PLATFORM" : accessLevel,
    organizationId: isSuperAdmin ? null : organizationId,
    schoolId: isSuperAdmin ? null : schoolId,
    academicYearId: academicYearId ?? null,
    roleCodes,
    permissions,
  };

  return {
    payload,
    profile: {
      id: user.id,
      emailId: user.emailId,
      isVerified: user.isVerified,
      accessLevel: payload.accessLevel,
      organizationId: payload.organizationId,
      schoolId: payload.schoolId,
      academicYearId: payload.academicYearId,
      roleCodes,
      permissions,
      isSuperAdmin,
      membershipType: membership?.membershipType ?? null,
      themePreference: user.themePreference === "light" || user.themePreference === "dark"
        ? user.themePreference
        : "system",
      profile: user.schoolCreatorProfile,
      organization: user.organization ?? membership?.organization ?? null,
      school: user.school,
    },
  };
}

export class AuthService {
  async login(input: unknown) {
    const body = loginSchema.parse(input);
    const email = body.email.toLowerCase();

    const since = new Date(Date.now() - 15 * 60 * 1000);
    const failures = await prisma.loginAttempt.count({
      where: { email, success: false, createdAt: { gte: since } },
    });
    if (failures >= 8) {
      throw new AppError("Account temporarily locked after too many failed logins. Wait 15 minutes.", 429);
    }

    const user = await authRepository.findUserByEmail(body.email);
    if (!user || !user.isActive) {
      await prisma.loginAttempt.create({ data: { email, success: false } });
      throw new AppError("Invalid email or password", 401);
    }

    const ok = await verifyPassword(body.password, user.password);
    if (!ok) {
      await prisma.loginAttempt.create({ data: { email, userId: user.id, success: false } });
      throw new AppError("Invalid email or password", 401);
    }
    await prisma.loginAttempt.deleteMany({
      where: { email, success: false, createdAt: { gte: since } },
    });
    await prisma.loginAttempt.create({ data: { email, userId: user.id, success: true } });

    let selectedMembership = user.memberships[0] ?? null;
    if (body.orgSlug) {
      const orgSlug = body.orgSlug.toLowerCase();
      const membership = user.memberships.find(
        (m) => m.organization.slug === orgSlug,
      );
      if (!membership) {
        throw new AppError("User does not belong to this organization", 403);
      }
      if (membership.organization.status !== "ACTIVE") {
        throw new AppError("Organization is suspended", 403);
      }
      selectedMembership = membership;
    } else if (
      !user.roles.some((r) => r.role.roleCode === "SUPER_ADMIN") &&
      user.memberships[0]?.organization.status === "SUSPENDED"
    ) {
      throw new AppError("Organization is suspended", 403);
    }

    const { payload, profile } = buildAuthPayload(user, null, undefined, selectedMembership);
    const refreshExpiresMs = parseDurationToMs(config.jwt.refreshExpiresIn);
    const expiresAt = new Date(Date.now() + refreshExpiresMs);

    const familyId = randomUUID();
    const session = await authRepository.createSession({
      userId: user.id,
      familyId,
      refreshTokenHash: "pending",
      expiresAt,
    });

    const accessToken = signAccessToken({ ...payload, sid: session.id });
    const refreshToken = signRefreshToken({ sub: user.id, sid: session.id });
    const refreshTokenHash = hashToken(refreshToken);
    const saved = await prisma.session.update({
      where: { id: session.id },
      data: { refreshTokenHash },
    });
    await sessionStore.cacheSession({
      id: saved.id,
      userId: saved.userId,
      familyId: saved.familyId,
      refreshTokenHash: saved.refreshTokenHash,
      previousRefreshTokenHash: saved.previousRefreshTokenHash,
      previousTokenExpiresAt: saved.previousTokenExpiresAt,
      isRevoked: saved.isRevoked,
      expiresAt: saved.expiresAt,
    });

    return { accessToken, refreshToken, user: profile };
  }

  async refresh(refreshToken: string | undefined, accessToken?: string) {
    if (!refreshToken) {
      throw new AppError("Refresh token required", 401);
    }
    let decoded: { sub: number; sid: number };
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError("Invalid refresh token", 401);
    }

    const presentedHash = hashToken(refreshToken);
    let session = await sessionStore.getSession(decoded.sid);
    session = await this.assertUsableSession(session, decoded.sub, presentedHash);

    const user = await authRepository.findUserById(decoded.sub);
    if (!user || !user.isActive) {
      throw new AppError("User not found", 401);
    }
    const prior = accessToken ? decodeAccessTokenIgnoreExp(accessToken) : null;
    const context = await this.resolveSessionClaims(user, {
      academicYearId: prior?.academicYearId ?? null,
      schoolId: prior?.schoolId ?? null,
    });
    const { payload, profile } = buildAuthPayload(
      user,
      context.academicYearId,
      context.schoolId,
      pickMembership(user, prior?.organizationId),
    );

    if (this.isGraceReuse(session, presentedHash)) {
      return { accessToken: signAccessToken({ ...payload, sid: session.id }), user: profile, rotated: false as const };
    }

    const nextRefreshToken = signRefreshToken({ sub: user.id, sid: session.id });
    const nextHash = hashToken(nextRefreshToken);
    const rotated = await sessionStore.rotateIfMatch(session.id, session.refreshTokenHash, nextHash);
    if (rotated) {
      return {
        accessToken: signAccessToken({ ...payload, sid: session.id }),
        refreshToken: nextRefreshToken,
        user: profile,
        rotated: true as const,
      };
    }

    const authoritative = await sessionStore.getSessionFromDb(session.id);
    if (!authoritative || authoritative.isRevoked || authoritative.userId !== decoded.sub) {
      throw new AppError("Invalid refresh token", 401);
    }
    if (this.isGraceReuse(authoritative, presentedHash)) {
      return { accessToken: signAccessToken({ ...payload, sid: session.id }), user: profile, rotated: false as const };
    }

    await this.revokeStolenFamily(authoritative, decoded.sub);
    throw new AppError("Invalid refresh token", 401);
  }

  private async assertUsableSession(
    session: SessionRecord | null,
    userId: number,
    presentedHash: string,
  ): Promise<SessionRecord> {
    if (!session || session.userId !== userId || session.expiresAt < new Date()) {
      throw new AppError("Invalid refresh token", 401);
    }

    const familyRevoked = await sessionStore.isFamilyRevoked(session.familyId);
    if (session.isRevoked || familyRevoked) {
      throw new AppError("Invalid refresh token", 401);
    }

    if (tokensEqual(session.refreshTokenHash, presentedHash) || this.isGraceReuse(session, presentedHash)) {
      return session;
    }

    const fromDb = await sessionStore.getSessionFromDb(session.id);
    if (!fromDb || fromDb.userId !== userId || fromDb.expiresAt < new Date() || fromDb.isRevoked) {
      throw new AppError("Invalid refresh token", 401);
    }
    if (tokensEqual(fromDb.refreshTokenHash, presentedHash) || this.isGraceReuse(fromDb, presentedHash)) {
      return fromDb;
    }

    await this.revokeStolenFamily(fromDb, userId);
    throw new AppError("Invalid refresh token", 401);
  }

  private isGraceReuse(session: SessionRecord, presentedHash: string): boolean {
    if (!session.previousRefreshTokenHash || !session.previousTokenExpiresAt) return false;
    if (session.previousTokenExpiresAt.getTime() < Date.now()) return false;
    return tokensEqual(session.previousRefreshTokenHash, presentedHash);
  }

  private async revokeStolenFamily(session: SessionRecord, userId: number) {
    await sessionStore.revokeFamily(session.familyId);
    await writeAuditLog({
      action: "AUTH_REFRESH_REUSE",
      entityType: "Session",
      entityId: session.id,
      userId,
      metadata: { familyId: session.familyId, graceMs: REFRESH_GRACE_MS },
    });
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return { ok: true };
    try {
      const decoded = verifyRefreshToken(refreshToken);
      await sessionStore.revokeSession(decoded.sid);
    } catch {
      // ignore
    }
    return { ok: true };
  }

  async me(
    userId: number,
    claims?: { academicYearId?: number | null; schoolId?: number | null; organizationId?: number | null },
  ) {
    const user = await authRepository.findUserById(userId);
    if (!user) {
      throw new AppError("User not found", 404);
    }
    const context = await this.resolveSessionClaims(user, claims);
    return buildAuthPayload(
      user,
      context.academicYearId,
      context.schoolId,
      pickMembership(user, claims?.organizationId),
    ).profile;
  }

  async updateMe(
    userId: number,
    input: unknown,
    claims?: { academicYearId?: number | null; schoolId?: number | null; organizationId?: number | null },
  ) {
    const body = updateMeSchema.parse(input);
    await prisma.user.update({
      where: { id: userId },
      data: { themePreference: body.themePreference },
    });
    return this.me(userId, claims);
  }

  /** Enter academic session context; re-issues access token with SESSION level. */
  async setContext(userId: number, input: unknown, organizationId?: number | null, sessionId?: number) {
    const body = contextSchema.parse(input ?? {});
    const user = await authRepository.findUserById(userId);
    if (!user) throw new AppError("User not found", 404);

    const context = await this.resolveSessionClaims(user, {
      academicYearId: body.academicYearId ?? null,
      schoolId: body.schoolId ?? null,
    });
    const { payload, profile } = buildAuthPayload(
      user,
      context.academicYearId,
      context.schoolId,
      pickMembership(user, organizationId),
    );
    const accessToken = signAccessToken(sessionId ? { ...payload, sid: sessionId } : payload);
    return { accessToken, user: profile };
  }

  private async resolveSessionClaims(
    user: NonNullable<Awaited<ReturnType<typeof authRepository.findUserById>>>,
    claims?: { academicYearId?: number | null; schoolId?: number | null },
  ): Promise<{ academicYearId: number | null; schoolId: number | null | undefined }> {
    const academicYearId = claims?.academicYearId ?? null;
    if (!academicYearId) {
      return { academicYearId: null, schoolId: undefined };
    }
    const year = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
      include: { school: true },
    });
    if (!year) return { academicYearId: null, schoolId: undefined };

    const isSuperAdmin = user.roles.some((ur) => ur.role.roleCode === "SUPER_ADMIN");
    if (!isSuperAdmin) {
      // Resolve tenancy the same way buildAuthPayload does -- membership first, then
      // the User columns. Reading only the columns meant a membership-only account
      // would skip the check entirely and be handed a SESSION token for another
      // tenant's year. Fail closed when no organization can be established.
      const { organizationId, schoolId } = resolveUserTenancy(user);
      if (organizationId == null) {
        throw new AppError("User is not attached to an organization", 403);
      }
      if (year.school.organizationId !== organizationId) {
        throw new AppError("Access denied", 403);
      }
      if (schoolId != null && schoolId !== year.schoolId) {
        throw new AppError("Access denied for this school", 403);
      }
    }
    return { academicYearId: year.id, schoolId: year.schoolId };
  }

  /**
   * Step 1 — request a code.
   *
   * The response is identical whether or not the address exists, so the endpoint
   * cannot be used to enumerate accounts. Mail is sent through `sendSafely`, so a
   * Resend outage never turns into a different-looking response either.
   */
  async forgotPassword(input: unknown) {
    const body = forgotPasswordSchema.parse(input);
    const email = body.email.toLowerCase();

    const generic = {
      ok: true as const,
      email: maskEmail(email),
      otpLength: config.otp.length,
      expiresInSeconds: config.otp.ttlMinutes * 60,
      resendAfterSeconds: config.otp.resendCooldownSeconds,
    };

    const user = await authRepository.findUserByEmail(email);
    if (!user || !user.isActive) return generic;

    const issued = await otpService.issue({
      userId: user.id,
      type: OTP_TYPES.PASSWORD_RESET,
      destination: user.emailId,
    });

    const profile = user.schoolCreatorProfile;
    const sent = await mailService.sendSafely(
      passwordResetOtpMail({
        to: user.emailId,
        otp: issued.otp,
        ttlMinutes: config.otp.ttlMinutes,
        recipientName: profile ? `${profile.firstName} ${profile.lastName}`.trim() : null,
      }),
    );

    await writeAuditLog({
      action: "AUTH_PASSWORD_RESET_REQUESTED",
      entityType: "User",
      entityId: user.id,
      userId: user.id,
      metadata: { otpId: issued.recordId, delivered: sent?.delivered ?? false },
    });

    if (config.isDev && !sent?.delivered) {
      console.log(`[dev] password reset OTP for ${user.emailId}: ${issued.otp}`);
    }

    return {
      ...generic,
      expiresInSeconds: issued.expiresInSeconds,
      resendAfterSeconds: issued.resendAfterSeconds,
    };
  }

  /** Step 2 — trade a correct code for a short-lived reset token. */
  async verifyResetOtp(input: unknown) {
    const body = verifyResetOtpSchema.parse(input);
    const user = await authRepository.findUserByEmail(body.email);
    if (!user || !user.isActive) {
      throw new AppError("This code has expired. Request a new one.", 400);
    }
    const record = await otpService.verify({
      userId: user.id,
      type: OTP_TYPES.PASSWORD_RESET,
      otp: body.otp,
    });
    return otpService.issueResetToken(record);
  }

  /**
   * Step 3 — set the new password. Takes the reset token from step 2, or an
   * email + OTP pair directly so a scripted client can do it in one call.
   */
  async resetPassword(input: unknown) {
    const body = resetPasswordSchema.parse(input);

    let userId: number;
    let otpId: number;

    if (body.resetToken) {
      const record = await otpService.readResetToken(body.resetToken);
      userId = record.userId!;
      otpId = record.id;
    } else {
      const user = await authRepository.findUserByEmail(body.email!);
      if (!user || !user.isActive) {
        throw new AppError("This code has expired. Request a new one.", 400);
      }
      const record = await otpService.verify({
        userId: user.id,
        type: OTP_TYPES.PASSWORD_RESET,
        otp: body.otp!,
      });
      userId = user.id;
      otpId = record.id;
    }

    const passwordHash = await hashPassword(body.newPassword);
    await prisma.$transaction([
      prisma.otpVerification.update({
        where: { id: otpId },
        data: { verifiedAt: new Date(), consumedAt: new Date() },
      }),
      prisma.user.update({ where: { id: userId }, data: { password: passwordHash } }),
      // Clear the lockout counter: the account holder just proved control of the inbox.
      prisma.loginAttempt.deleteMany({ where: { userId, success: false } }),
    ]);

    // A password change ends every existing session on every device.
    await sessionStore.revokeAllUserSessions(userId);
    await writeAuditLog({
      action: "AUTH_PASSWORD_RESET_COMPLETED",
      entityType: "User",
      entityId: userId,
      userId,
      metadata: { otpId },
    });

    return { ok: true };
  }

  /** The session the caller's own refresh cookie belongs to, if it is theirs. */
  private currentSessionId(userId: number, refreshToken?: string) {
    if (!refreshToken) return null;
    try {
      const decoded = verifyRefreshToken(refreshToken);
      return decoded.sub === userId ? decoded.sid : null;
    } catch {
      return null;
    }
  }

  async listSessions(userId: number, refreshToken?: string) {
    const current = this.currentSessionId(userId, refreshToken);
    const rows = await prisma.session.findMany({
      where: { userId, isRevoked: false, expiresAt: { gt: new Date() } },
      // updatedAt moves each time the device renews its sign-in, so it is the last use.
      select: { id: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((r) => ({ id: r.id, signedInAt: r.createdAt, lastUsedAt: r.updatedAt, current: r.id === current }));
  }

  async revokeOtherSessions(userId: number, refreshToken?: string) {
    const current = this.currentSessionId(userId, refreshToken);
    if (!current) throw new AppError("Sign in again to do this", 401);
    const others = await prisma.session.findMany({
      where: { userId, isRevoked: false, id: { not: current } },
      select: { id: true },
    });
    await Promise.all(others.map((s) => sessionStore.revokeSession(s.id)));
    await writeAuditLog({
      action: "AUTH_OTHER_SESSIONS_ENDED",
      entityType: "User",
      entityId: userId,
      userId,
      metadata: { count: others.length },
    });
    return { signedOut: others.length };
  }

  async revokeSession(userId: number, sessionId: number) {
    const session = await prisma.session.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new AppError("Session not found", 404);
    await sessionStore.revokeSession(sessionId);
    return { ok: true };
  }
}

export const authService = new AuthService();
