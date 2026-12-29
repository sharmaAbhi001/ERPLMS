import { staffRepository } from "./staff.repository";

/**
 * Business logic layer for Staff.
 * Services do not import Prisma directly.
 */
export class StaffService {
  constructor(private readonly repository = staffRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const staffService = new StaffService();
