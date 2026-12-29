import { timetableRepository } from "./timetable.repository";

/**
 * Business logic layer for Timetable.
 * Services do not import Prisma directly.
 */
export class TimetableService {
  constructor(private readonly repository = timetableRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const timetableService = new TimetableService();
