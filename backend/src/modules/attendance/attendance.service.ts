import { attendanceRepository } from "./attendance.repository";

/**
 * Business logic layer for Attendance.
 * Services do not import Prisma directly.
 */
export class AttendanceService {
  constructor(private readonly repository = attendanceRepository) {}

  // TODO: implement domain rules

  async listStub(): Promise<unknown[]> {
    return this.repository.findAllStub();
  }
}

export const attendanceService = new AttendanceService();
