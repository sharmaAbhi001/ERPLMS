import { prisma } from "../../infrastructure/prisma/prisma.client";

/**
 * Data-access layer for Schools.
 * Always use the shared Prisma client (generated client under src/generated/prisma).
 */
export class SchoolsRepository {
  // TODO: implement queries via prisma model delegates
  // Keep prisma usage confined to this layer.

  protected readonly db = prisma;

  async findAllStub(): Promise<unknown[]> {
    return [];
  }
}

export const schoolsRepository = new SchoolsRepository();
