import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma";
import { config } from "../../config";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

/**
 * Prisma wired through the `pg` driver adapter.
 *
 * Neon idle-closes TCP sockets used by Prisma's default engine query path, which
 * surfaces as: "Error in PostgreSQL connection: Closed" and aborted TXs (P2028).
 * Using `@prisma/adapter-pg` keeps a managed pool with keep-alive suited to Neon.
 *
 * Use the Neon *pooled* connection string in DATABASE_URL
 * (`…-pooler.…neon.tech` + `sslmode=require`).
 */
function createPrismaClient(): PrismaClient {
  const isNeon = /neon\.tech/i.test(config.databaseUrl);

  const adapter = new PrismaPg(
    {
      connectionString: config.databaseUrl,
      // Small app pool; Neon pooler sits in front when using -pooler host.
      max: isNeon ? 5 : 10,
      idleTimeoutMillis: isNeon ? 20_000 : 30_000,
      connectionTimeoutMillis: 15_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      ssl: isNeon ? { rejectUnauthorized: false } : undefined,
    },
    {
      onPoolError: (err) => {
        console.error("[pg pool] idle client error:", err.message);
      },
      onConnectionError: (err) => {
        console.error("[pg connection] error:", err.message);
      },
    },
  );

  return new PrismaClient({
    adapter,
    log: config.isDev ? ["error", "warn"] : ["error"],
    // Default interactive TX timeout is 5s — too low for Neon RTT on admit/fees.
    transactionOptions: {
      maxWait: 15_000,
      timeout: 60_000,
    },
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (config.isDev) {
  globalForPrisma.prisma = prisma;
}

export type { PrismaClient } from "../../generated/prisma";
