import { prisma } from "../../infrastructure/prisma/prisma.client";

/**
 * Data-access layer for Teachers.
 * Always use the shared Prisma client (generated client under src/generated/prisma).
 */
export class TeachersRepository {
  // TODO: implement queries via prisma model delegates
  // Keep prisma usage confined to this layer.

  protected readonly db = prisma;

  async findAllStub(): Promise<unknown[]> {
    return [];
  }
}

export const teachersRepository = new TeachersRepository();
