import { rbacRepository } from "./rbac.repository";

/**
 * Business logic layer for RBAC.
 * Services do not import Prisma directly.
 */
export class RbacService {
  constructor(private readonly repository = rbacRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const rbacService = new RbacService();
