import { usersRepository } from "./users.repository";

/**
 * Business logic layer for Users.
 * Services do not import Prisma directly.
 */
export class UsersService {
  constructor(private readonly repository = usersRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const usersService = new UsersService();
