import crypto from "crypto";
import jwt from "jsonwebtoken";
import { config } from "../config";
import type { AccessLevel } from "./rbac";

export type AccessTokenPayload = {
  sub: number;
  emailId: string;
  accessLevel: AccessLevel;
  organizationId: number | null;
  schoolId: number | null;
  academicYearId: number | null;
  roleCodes: string[];
  permissions: string[];
  /** The sign-in this token belongs to. Older tokens have none. */
  sid?: number;
};

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, config.jwt.accessSecret, {
    expiresIn: config.jwt.accessExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, config.jwt.accessSecret) as unknown as AccessTokenPayload;
}

/** Read claims from an access token even if it has expired (used to preserve session on refresh). */
export function decodeAccessTokenIgnoreExp(token: string): AccessTokenPayload | null {
  try {
    return jwt.verify(token, config.jwt.accessSecret, {
      ignoreExpiration: true,
    }) as unknown as AccessTokenPayload;
  } catch {
    return null;
  }
}

export function signRefreshToken(payload: { sub: number; sid: number }): string {
  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

export function verifyRefreshToken(token: string): { sub: number; sid: number } {
  return jwt.verify(token, config.jwt.refreshSecret) as unknown as {
    sub: number;
    sid: number;
  };
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Constant-time compare for hex hashes. Length mismatch is not equal. */
export function tokensEqual(left: string | null | undefined, right: string | null | undefined): boolean {
  if (!left || !right) return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) return THIRTY_DAYS_MS;
  const value = Number(match[1]);
  const unit = match[2];
  switch (unit) {
    case "s":
      return value * 1000;
    case "m":
      return value * 60 * 1000;
    case "h":
      return value * 60 * 60 * 1000;
    case "d":
      return value * 24 * 60 * 60 * 1000;
    default:
      return THIRTY_DAYS_MS;
  }
}
