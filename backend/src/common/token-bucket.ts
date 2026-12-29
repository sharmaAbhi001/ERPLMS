import type { NextFunction, Request, Response } from "express";
import { AppError } from "./AppError";
import { decodeAccessTokenIgnoreExp, verifyRefreshToken } from "./jwt";
import { redisTakeToken } from "../infrastructure/redis/redis.client";

/**
 * Token bucket: each signed-in session owns a bucket of tokens. A call takes one, and the
 * bucket fills again at a steady rate, so a quick burst (opening a page) is fine and only
 * a constant flood is slowed down. One busy person never slows down another, even when a
 * whole school shares one internet address.
 */
export type BucketSize = { capacity: number; perSecond: number };

/** Everyday calls: 120 at once, then 4 a second. A page needs about 5 to 10. */
export const SESSION_BUCKET: BucketSize = { capacity: 120, perSecond: 4 };
/** Asking to stay signed in: one per page reload, so 30 at once, then one every 5 seconds. */
export const REFRESH_BUCKET: BucketSize = { capacity: 30, perSecond: 0.2 };
/** Calls from people who are not signed in have only their internet address to go by. */
export const ADDRESS_BUCKET: BucketSize = { capacity: 300, perSecond: 10 };

type Held = { tokens: number; at: number; fullAt: number };
const held = new Map<string, Held>();
const SWEEP_ABOVE = 20_000;

/** Takes one token. Returns 0 when the call may go on, else the seconds to wait. */
export function takeFromMemory(key: string, size: BucketSize, now = Date.now()): number {
  if (held.size > SWEEP_ABOVE) for (const [k, b] of held) if (b.fullAt <= now) held.delete(k);
  const before = held.get(key) ?? { tokens: size.capacity, at: now };
  const tokens = Math.min(size.capacity, before.tokens + (Math.max(0, now - before.at) / 1000) * size.perSecond);
  const allowed = tokens >= 1;
  const left = allowed ? tokens - 1 : tokens;
  held.set(key, { tokens: left, at: now, fullAt: now + ((size.capacity - left) / size.perSecond) * 1000 });
  return allowed ? 0 : Math.ceil((1 - tokens) / size.perSecond);
}

async function take(key: string, size: BucketSize, res: Response, next: NextFunction) {
  const wait = (await redisTakeToken(`tb:${key}`, size.capacity, size.perSecond)) ?? takeFromMemory(key, size);
  if (!wait) return next();
  res.setHeader("Retry-After", String(wait));
  return next(new AppError(`Too many requests. Try again in ${wait} ${wait === 1 ? "second" : "seconds"}.`, 429));
}

/** Whose bucket pays for this call. Only a token we signed counts, so a made-up one cannot get a new bucket. */
function callerKey(req: Request): string | null {
  const header = req.headers.authorization;
  const claims = header?.startsWith("Bearer ") ? decodeAccessTokenIgnoreExp(header.slice(7)) : null;
  if (!claims) return null;
  return claims.sid ? `session:${claims.sid}` : `user:${claims.sub}`;
}

function refreshKey(req: Request): string | null {
  const token = (req.cookies?.refreshToken ?? req.body?.refreshToken) as string | undefined;
  if (!token) return null;
  try {
    return `refresh:${verifyRefreshToken(token).sid}`;
  } catch {
    return null;
  }
}

/** Runs once for every API call, before any route. */
export function sessionRateLimit() {
  return (req: Request, res: Response, next: NextFunction) => {
    const refreshing = req.path === "/auth/refresh";
    const key = refreshing ? refreshKey(req) : callerKey(req);
    if (!key) return void take(`address:${req.ip}`, ADDRESS_BUCKET, res, next).catch(next);
    return void take(key, refreshing ? REFRESH_BUCKET : SESSION_BUCKET, res, next).catch(next);
  };
}
