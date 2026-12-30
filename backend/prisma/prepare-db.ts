/**
 * Gets the database ready before the app starts. Safe to run on every release.
 *  - empty database: builds everything in one step, then adds roles and the Super Admin
 *  - database in use: applies only the new migrations
 */
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config();

/** Every migration up to this one is already inside start/schema.sql. */
const INCLUDED_UP_TO = "20261229200000_absence_and_safe_resend";

const migrationsDir = path.join(__dirname, "migrations");

const run = (...args: string[]) => execFileSync("npx", args, { stdio: "inherit", shell: process.platform === "win32" });

async function buildEmpty(db: Client) {
  const included = fs
    .readdirSync(migrationsDir)
    .filter((name) => /^\d{14}_/.test(name) && name <= INCLUDED_UP_TO)
    .sort();

  // One transaction: if the power goes, the database is still empty and the next start tries again.
  await db.query("BEGIN");
  await db.query(fs.readFileSync(path.join(__dirname, "start", "schema.sql"), "utf8"));
  // Prisma's own list of finished migrations, so that it runs only the later ones.
  await db.query(`CREATE TABLE "_prisma_migrations" (
    "id" VARCHAR(36) PRIMARY KEY NOT NULL,
    "checksum" VARCHAR(64) NOT NULL,
    "finished_at" TIMESTAMPTZ,
    "migration_name" VARCHAR(255) NOT NULL,
    "logs" TEXT,
    "rolled_back_at" TIMESTAMPTZ,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "applied_steps_count" INTEGER NOT NULL DEFAULT 0
  )`);
  for (const name of included) {
    const file = fs.readFileSync(path.join(migrationsDir, name, "migration.sql"));
    await db.query(
      `INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, applied_steps_count)
       VALUES ($1, $2, now(), $3, 1)`,
      [randomUUID(), createHash("sha256").update(file).digest("hex"), name],
    );
  }
  await db.query("COMMIT");
}

async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const tables = await db.query(
      "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'",
    );
    if (tables.rows[0].n === 0) {
      console.log("Empty database: building it");
      await buildEmpty(db);
    }

    run("prisma", "migrate", "deploy");

    // The seed also resets some role links, so it is only for a database without a Super Admin.
    const admins = await db.query(
      `SELECT count(*)::int AS n FROM "UserRole" ur JOIN "Role" r ON r.id = ur."roleId"
       WHERE r."roleCode" = 'SUPER_ADMIN'`,
    );
    if (admins.rows[0].n === 0) {
      console.log("No Super Admin yet: adding roles and the Super Admin");
      run("tsx", "prisma/seed.ts");
    }
    console.log("Database is ready");
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error("Database is not ready:", err instanceof Error ? err.message : err);
  process.exit(1);
});
