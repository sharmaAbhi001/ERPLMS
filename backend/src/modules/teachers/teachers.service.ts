import { teachersRepository } from "./teachers.repository";

/**
 * Business logic layer for Teachers.
 * Services do not import Prisma directly.
 */
export class TeachersService {
  constructor(private readonly repository = teachersRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const teachersService = new TeachersService();
