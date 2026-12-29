import { examsRepository } from "./exams.repository";

/**
 * Business logic layer for Exams.
 * Services do not import Prisma directly.
 */
export class ExamsService {
  constructor(private readonly repository = examsRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const examsService = new ExamsService();
