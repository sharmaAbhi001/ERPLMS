import { plansRepository } from "./plans.repository";

/**
 * Business logic layer for Plans.
 * Services do not import Prisma directly.
 */
export class PlansService {
  constructor(private readonly repository = plansRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const plansService = new PlansService();
