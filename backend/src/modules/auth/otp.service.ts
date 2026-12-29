import { randomInt } from "crypto";
import jwt from "jsonwebtoken";
import { AppError } from "../../common/AppError";
import { hashToken, tokensEqual } from "../../common/jwt";
import { config } from "../../config";
import { otpRepository, type OtpType } from "./otp.repository";

const RESET_TOKEN_PURPOSE = "PASSWORD_RESET_TOKEN";

export type ResetTokenClaims = {
  sub: number;
  otpId: number;
  purpose: typeof RESET_TOKEN_PURPOSE;
};

/** Cryptographically uniform code with no leading zero, so length is stable. */
function generateOtp(length: number): string {
  const min = 10 ** (length - 1);
  return String(randomInt(min, 10 ** length));
}

/**
 * Issues and verifies one-time codes.
 *
 * Deliberately separate from `AuthService`: any other flow (email verification,
 * staff invites) gets the same throttling, hashing and burn semantics for free.
 * Codes are stored only as SHA-256 hashes — a database leak yields no live codes.
 */
export class OtpService {
  /**
   * Creates a code, invalidating any outstanding one for the same purpose.
   * Throws 429 when the resend cooldown or the hourly cap is hit.
   */
  async issue(input: { userId: number; type: OtpType; destination: string }) {
    const { userId, type } = input;

    const latest = await otpRepository.findLatest(userId, type);
    if (latest) {
      const cooldownMs = config.otp.resendCooldownSeconds * 1000;
      const elapsedMs = Date.now() - latest.createdAt.getTime();
      if (elapsedMs < cooldownMs) {
        const waitSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000);
        throw new AppError(
          `A code was just sent. Try again in ${waitSeconds} second${waitSeconds === 1 ? "" : "s"}.`,
          429,
          { retryAfterSeconds: waitSeconds },
        );
      }
    }

    const lastHour = await otpRepository.countSince(
      userId,
      type,
      new Date(Date.now() - 60 * 60 * 1000),
    );
    if (lastHour >= config.otp.maxPerHour) {
      throw new AppError("Too many reset requests. Try again in an hour.", 429);
    }

    await otpRepository.consumeAllActive(userId, type);

    const otp = generateOtp(config.otp.length);
    const expiresAt = new Date(Date.now() + config.otp.ttlMinutes * 60 * 1000);
    const record = await otpRepository.create({
      userId,
      type,
      otpHash: hashToken(otp),
      destination: input.destination.toLowerCase(),
      expiresAt,
    });

    return {
      otp,
      recordId: record.id,
      expiresAt,
      expiresInSeconds: config.otp.ttlMinutes * 60,
      resendAfterSeconds: config.otp.resendCooldownSeconds,
    };
  }

  /**
   * Checks a submitted code. Each wrong guess costs one attempt; exhausting the
   * budget burns the code, so brute force needs a fresh email round-trip every
   * `OTP_MAX_ATTEMPTS` tries and is bounded by `OTP_MAX_PER_HOUR`.
   */
  async verify(input: { userId: number; type: OtpType; otp: string }) {
    const record = await otpRepository.findActive(input.userId, input.type);
    if (!record) {
      throw new AppError("This code has expired. Request a new one.", 400);
    }
    if (record.attempts >= config.otp.maxAttempts) {
      await otpRepository.markConsumed(record.id);
      throw new AppError("Too many incorrect attempts. Request a new code.", 429);
    }

    if (!tokensEqual(record.otpHash, hashToken(input.otp.trim()))) {
      const updated = await otpRepository.incrementAttempts(record.id);
      const remaining = Math.max(0, config.otp.maxAttempts - updated.attempts);
      if (remaining === 0) {
        await otpRepository.markConsumed(record.id);
        throw new AppError("Too many incorrect attempts. Request a new code.", 429);
      }
      throw new AppError(
        `Incorrect code. ${remaining} attempt${remaining === 1 ? "" : "s"} left.`,
        400,
        { attemptsRemaining: remaining },
      );
    }

    return record;
  }

  /**
   * Marks a verified code and mints the short-lived token that authorises the reset,
   * so the code itself never sits in the browser while a new password is typed.
   */
  async issueResetToken(record: { id: number; userId: number | null }) {
    if (record.userId == null) throw new AppError("Invalid reset request", 400);

    const windowMs = config.otp.ttlMinutes * 60 * 1000;
    await otpRepository.markVerified(record.id, new Date(Date.now() + windowMs));

    const claims: ResetTokenClaims = {
      sub: record.userId,
      otpId: record.id,
      purpose: RESET_TOKEN_PURPOSE,
    };
    return {
      resetToken: jwt.sign(claims, config.jwt.accessSecret, {
        expiresIn: Math.floor(windowMs / 1000),
      }),
      expiresInSeconds: Math.floor(windowMs / 1000),
    };
  }

  /** Validates a reset token against its still-unconsumed OTP row. */
  async readResetToken(token: string) {
    let claims: ResetTokenClaims;
    try {
      claims = jwt.verify(token, config.jwt.accessSecret) as unknown as ResetTokenClaims;
    } catch {
      throw new AppError("This reset session has expired. Start again.", 400);
    }
    if (claims.purpose !== RESET_TOKEN_PURPOSE) {
      throw new AppError("Invalid reset request", 400);
    }

    const record = await otpRepository.findById(claims.otpId);
    if (
      !record ||
      record.userId !== claims.sub ||
      record.consumedAt ||
      !record.verifiedAt ||
      record.expiresAt.getTime() < Date.now()
    ) {
      throw new AppError("This reset request is no longer valid. Start again.", 400);
    }
    return record;
  }
}

export const otpService = new OtpService();
