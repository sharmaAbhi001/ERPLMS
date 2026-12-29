import { parentsRepository } from "./parents.repository";

/**
 * Business logic layer for Parents.
 * Services do not import Prisma directly.
 */
export class ParentsService {
  constructor(private readonly repository = parentsRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const parentsService = new ParentsService();
