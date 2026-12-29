import { prisma } from "../../infrastructure/prisma/prisma.client";

/** Purposes a one-time code can serve. Stored as `OtpVerification.type`. */
export const OTP_TYPES = {
  PASSWORD_RESET: "PASSWORD_RESET",
  EMAIL_VERIFY: "EMAIL_VERIFY",
} as const;

export type OtpType = (typeof OTP_TYPES)[keyof typeof OTP_TYPES];

export class OtpRepository {
  create(data: {
    userId: number;
    type: OtpType;
    otpHash: string;
    destination: string;
    expiresAt: Date;
  }) {
    return prisma.otpVerification.create({ data });
  }

  /** Newest code still usable: neither consumed nor expired. */
  findActive(userId: number, type: OtpType) {
    return prisma.otpVerification.findFirst({
      where: { userId, type, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
  }

  /** Newest code in any state — drives the resend cooldown. */
  findLatest(userId: number, type: OtpType) {
    return prisma.otpVerification.findFirst({
      where: { userId, type },
      orderBy: { createdAt: "desc" },
    });
  }

  findById(id: number) {
    return prisma.otpVerification.findUnique({ where: { id } });
  }

  countSince(userId: number, type: OtpType, since: Date) {
    return prisma.otpVerification.count({
      where: { userId, type, createdAt: { gte: since } },
    });
  }

  incrementAttempts(id: number) {
    return prisma.otpVerification.update({
      where: { id },
      data: { attempts: { increment: 1 } },
    });
  }

  /** Accepts the code and re-opens the window so the user can type a new password. */
  markVerified(id: number, expiresAt: Date) {
    return prisma.otpVerification.update({
      where: { id },
      data: { verifiedAt: new Date(), expiresAt },
    });
  }

  markConsumed(id: number) {
    return prisma.otpVerification.update({
      where: { id },
      data: { consumedAt: new Date() },
    });
  }

  /** Issuing a new code kills every outstanding one for that user + purpose. */
  consumeAllActive(userId: number, type: OtpType) {
    return prisma.otpVerification.updateMany({
      where: { userId, type, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }
}

export const otpRepository = new OtpRepository();
