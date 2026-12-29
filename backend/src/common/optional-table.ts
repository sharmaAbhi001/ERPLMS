import { Prisma } from "../generated/prisma";

/**
 * Runs a query on a table that an older database may not have yet, so pages that existed
 * before the table keep working until the migration is applied there.
 */
export async function ifTableExists<T>(query: () => Promise<T>, otherwise: T): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") return otherwise;
    throw error;
  }
}
