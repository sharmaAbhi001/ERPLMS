import { createApp } from "./app";
import { config } from "./config";
import { applyAllLateFees } from "./modules/fees/late-fees";
import { prisma } from "./infrastructure/prisma/prisma.client";
import {
  connectRedis,
  disconnectRedis,
} from "./infrastructure/redis/redis.client";

const bootstrap = async () => {
  try {
    await prisma.$connect();
    console.log("Prisma connected");
  } catch (error) {
    console.error(
      "Database connection failed. App will not start. Check DATABASE_URL.",
      error instanceof Error ? error.message : error,
    );
    process.exit(1);
  }

  const redisStatus = await connectRedis();
  if (redisStatus === "up") {
    console.log("Redis connected");
  } else if (redisStatus === "disabled") {
    console.log("Redis disabled (REDIS_URL unset); serving from Postgres");
  } else {
    console.warn("Redis unreachable; cache disabled until it comes back");
  }

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`ERPLMS backend listening on http://localhost:${config.port}`);
  });

  // Late fees grow with the calendar, not with a click. Safe to repeat.
  const chargeLateFees = () => void applyAllLateFees().catch((err) => console.warn("Late fees failed", err));
  setTimeout(chargeLateFees, 60_000).unref();
  setInterval(chargeLateFees, 6 * 60 * 60_000).unref();

  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    try {
      await prisma.$disconnect();
      await disconnectRedis();
    } catch (err) {
      console.warn(
        "Prisma disconnect error",
        err instanceof Error ? err.message : err,
      );
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
};

void bootstrap();
