import { subjectsRepository } from "./subjects.repository";

/**
 * Business logic layer for Subjects.
 * Services do not import Prisma directly.
 */
export class SubjectsService {
  constructor(private readonly repository = subjectsRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const subjectsService = new SubjectsService();
