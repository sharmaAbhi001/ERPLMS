import { prisma } from "../../infrastructure/prisma/prisma.client";
import {
  redisDel,
  redisGet,
  redisSet,
} from "../../infrastructure/redis/redis.client";

export const REFRESH_GRACE_MS = 15_000;

export type SessionRecord = {
  id: number;
  userId: number;
  familyId: string;
  refreshTokenHash: string;
  previousRefreshTokenHash: string | null;
  previousTokenExpiresAt: Date | null;
  isRevoked: boolean;
  expiresAt: Date;
};

type CachedSession = {
  id: number;
  userId: number;
  familyId: string;
  refreshTokenHash: string;
  previousRefreshTokenHash: string | null;
  previousTokenExpiresAt: string | null;
  isRevoked: boolean;
  expiresAt: string;
};

function sessionKey(id: number) {
  return `session:${id}`;
}

function familyRevokedKey(familyId: string) {
  return `family:${familyId}:revoked`;
}

function ttlSeconds(expiresAt: Date): number {
  return Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
}

function toRecord(row: {
  id: number;
  userId: number;
  familyId: string;
  refreshTokenHash: string;
  previousRefreshTokenHash: string | null;
  previousTokenExpiresAt: Date | null;
  isRevoked: boolean;
  expiresAt: Date;
}): SessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    familyId: row.familyId,
    refreshTokenHash: row.refreshTokenHash,
    previousRefreshTokenHash: row.previousRefreshTokenHash,
    previousTokenExpiresAt: row.previousTokenExpiresAt,
    isRevoked: row.isRevoked,
    expiresAt: row.expiresAt,
  };
}

function parseCached(raw: string): SessionRecord | null {
  try {
    const parsed = JSON.parse(raw) as CachedSession;
    if (!parsed?.id || !parsed.familyId || !parsed.refreshTokenHash) return null;
    return {
      id: parsed.id,
      userId: parsed.userId,
      familyId: parsed.familyId,
      refreshTokenHash: parsed.refreshTokenHash,
      previousRefreshTokenHash: parsed.previousRefreshTokenHash,
      previousTokenExpiresAt: parsed.previousTokenExpiresAt
        ? new Date(parsed.previousTokenExpiresAt)
        : null,
      isRevoked: parsed.isRevoked,
      expiresAt: new Date(parsed.expiresAt),
    };
  } catch {
    return null;
  }
}

export class SessionStore {
  async cacheSession(session: SessionRecord): Promise<void> {
    if (session.expiresAt.getTime() <= Date.now()) return;
    const payload: CachedSession = {
      id: session.id,
      userId: session.userId,
      familyId: session.familyId,
      refreshTokenHash: session.refreshTokenHash,
      previousRefreshTokenHash: session.previousRefreshTokenHash,
      previousTokenExpiresAt: session.previousTokenExpiresAt?.toISOString() ?? null,
      isRevoked: session.isRevoked,
      expiresAt: session.expiresAt.toISOString(),
    };
    await redisSet(sessionKey(session.id), JSON.stringify(payload), ttlSeconds(session.expiresAt));
  }

  async getSessionFromDb(id: number): Promise<SessionRecord | null> {
    const row = await prisma.session.findUnique({ where: { id } });
    if (!row) return null;
    const record = toRecord(row);
    await this.cacheSession(record);
    return record;
  }

  /** Redis first; Postgres on miss or Redis down. */
  async getSession(id: number): Promise<SessionRecord | null> {
    const cached = await redisGet(sessionKey(id));
    if (cached) {
      const parsed = parseCached(cached);
      if (parsed) return parsed;
    }
    return this.getSessionFromDb(id);
  }

  async isFamilyRevoked(familyId: string): Promise<boolean> {
    const flag = await redisGet(familyRevokedKey(familyId));
    return flag === "1";
  }

  async rotateIfMatch(
    id: number,
    expectedHash: string,
    nextHash: string,
  ): Promise<SessionRecord | null> {
    const previousTokenExpiresAt = new Date(Date.now() + REFRESH_GRACE_MS);
    const result = await prisma.session.updateMany({
      where: { id, refreshTokenHash: expectedHash, isRevoked: false },
      data: {
        refreshTokenHash: nextHash,
        previousRefreshTokenHash: expectedHash,
        previousTokenExpiresAt,
      },
    });
    if (result.count === 0) return null;
    return this.getSessionFromDb(id);
  }

  async revokeSession(id: number): Promise<SessionRecord | null> {
    const existing = await prisma.session.findUnique({ where: { id } });
    if (!existing) return null;
    const row = await prisma.session.update({
      where: { id },
      data: { isRevoked: true },
    });
    await redisDel(sessionKey(id));
    return toRecord(row);
  }

  async revokeFamily(familyId: string): Promise<void> {
    const sessions = await prisma.session.findMany({
      where: { familyId },
      select: { id: true, expiresAt: true },
    });
    await prisma.session.updateMany({
      where: { familyId, isRevoked: false },
      data: { isRevoked: true },
    });
    if (sessions.length === 0) return;
    await redisDel(...sessions.map((s) => sessionKey(s.id)));
    const maxExpiry = Math.max(...sessions.map((s) => s.expiresAt.getTime()), Date.now());
    await redisSet(familyRevokedKey(familyId), "1", ttlSeconds(new Date(maxExpiry)));
  }

  async revokeAllUserSessions(userId: number): Promise<void> {
    const sessions = await prisma.session.findMany({
      where: { userId },
      select: { id: true, familyId: true, expiresAt: true },
    });
    await prisma.session.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true },
    });
    if (sessions.length === 0) return;
    await redisDel(...sessions.map((s) => sessionKey(s.id)));
    const families = new Map<string, Date>();
    for (const session of sessions) {
      const current = families.get(session.familyId);
      if (!current || session.expiresAt > current) {
        families.set(session.familyId, session.expiresAt);
      }
    }
    await Promise.all(
      [...families.entries()].map(([familyId, expiresAt]) =>
        redisSet(familyRevokedKey(familyId), "1", ttlSeconds(expiresAt)),
      ),
    );
  }
}

export const sessionStore = new SessionStore();
