import type { NextFunction, Request, Response } from "express";
import { AppError } from "./AppError";
import { redisIncr } from "../infrastructure/redis/redis.client";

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

const REFRESH_WINDOW_MS = 15 * 60 * 1000;
/**
 * Counted per internet address, and a whole school usually shares one. Every page
 * reload asks for a refresh, so this must fit hundreds of people at the same time.
 * Refresh tokens are long random values, so a low cap adds no protection.
 */
const REFRESH_MAX = 3000;

export function refreshRateLimit() {
  const memoryFallback = rateLimit({
    windowMs: REFRESH_WINDOW_MS,
    max: REFRESH_MAX,
    key: (req) => `refresh:${req.ip}`,
  });

  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip ?? "unknown";
    const count = await redisIncr(`rl:refresh:${ip}`, Math.ceil(REFRESH_WINDOW_MS / 1000));
    if (count === null) {
      return memoryFallback(req, res, next);
    }
    if (count > REFRESH_MAX) {
      return next(new AppError("Too many requests. Try again shortly.", 429));
    }
    next();
  };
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
