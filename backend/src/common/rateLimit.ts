import type { NextFunction, Request, Response } from "express";
import { AppError } from "./AppError";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export function rateLimit(opts: { windowMs: number; max: number; key?: (req: Request) => string }) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = opts.key ? opts.key(req) : `${req.ip}:${req.path}`;
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt < now) {
      buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
      return next();
    }
    existing.count += 1;
    if (existing.count > opts.max) {
      return next(new AppError("Too many requests. Try again shortly.", 429));
    }
    return next();
  };
}

export function loginRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    key: (req) => `login:${req.ip}:${String(req.body?.email ?? "").toLowerCase()}`,
  });
}

/**
 * Reset-request throttle, keyed by IP + email so one noisy client cannot lock the
 * endpoint for everyone. The per-account cooldown and hourly cap live in
 * `OtpService` and keep working when the caller changes IP.
 */
export function forgotPasswordRateLimit() {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    key: (req) => `forgot:${req.ip}:${String(req.body?.email ?? "").toLowerCase()}`,
  });
}

/** Code-submission throttle: caps guessing across accounts from one IP. */
export function otpVerifyRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    key: (req) => `otp:${req.ip}`,
  });
}
