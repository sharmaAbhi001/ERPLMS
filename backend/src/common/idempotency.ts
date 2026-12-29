import { createHash } from "node:crypto";
import type { Request } from "express";
import { Prisma } from "../generated/prisma";
import { prisma } from "../infrastructure/prisma/prisma.client";
import { AppError } from "./AppError";

export type SafeAction = "FEE_PAYMENT" | "ATTENDANCE";

/**
 * Makes one save safe to send again. The browser gives each save its own key (the
 * `Idempotency-Key` header) and repeats that key on every try. The key is stored in the
 * same database transaction as the save itself, so either both exist or neither does:
 * a second try finds the key and gets the first result, never a second entry.
 */
export class SafeResend {
  private constructor(
    private readonly userId: number,
    private readonly key: string,
    private readonly action: SafeAction,
    private readonly hash: string,
  ) {}

  /** Null when the caller sent no key; the save then works as it did before keys existed. */
  static from(req: Request, action: SafeAction, content: unknown): SafeResend | null {
    const key = req.get("Idempotency-Key");
    if (!key) return null;
    if (!/^[\w-]{16,80}$/.test(key)) throw new AppError("The Idempotency-Key is not valid", 400);
    return new SafeResend(req.user!.id, key, action, createHash("sha256").update(JSON.stringify(content)).digest("hex"));
  }

  /** The id this key already saved, if any. */
  async earlier(): Promise<number | null> {
    const row = await prisma.idempotencyKey.findUnique({ where: { userId_key: { userId: this.userId, key: this.key } } });
    if (!row) return null;
    if (row.action !== this.action || row.requestHash !== this.hash) {
      throw new AppError("This was already sent with different details. Check what was saved, then enter it again.", 422);
    }
    return row.resultId;
  }

  /** First step of the transaction. A second try at the same moment waits here, then fails with P2002. */
  async claim(tx: Prisma.TransactionClient) {
    await tx.idempotencyKey.create({ data: { userId: this.userId, key: this.key, action: this.action, requestHash: this.hash } });
  }

  /** Last step of the transaction. */
  async finish(tx: Prisma.TransactionClient, resultId: number) {
    await tx.idempotencyKey.update({ where: { userId_key: { userId: this.userId, key: this.key } }, data: { resultId } });
  }
}

/** Runs `save` once per key. `fresh` is false when an earlier try had already done it. */
export async function saveOnce<T>(
  safe: SafeResend | null,
  save: () => Promise<T>,
  load: (id: number) => Promise<T>,
): Promise<{ value: T; fresh: boolean }> {
  if (!safe) return { value: await save(), fresh: true };
  const before = await safe.earlier();
  if (before) return { value: await load(before), fresh: false };
  try {
    return { value: await save(), fresh: true };
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    const now = await safe.earlier();
    if (!now) throw error;
    return { value: await load(now), fresh: false };
  }
}
