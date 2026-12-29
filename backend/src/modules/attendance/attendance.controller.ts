import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { attendanceService } from "./attendance.service";

/**
 * HTTP adapter layer for Attendance.
 */
export class AttendanceController {
  constructor(private readonly service = attendanceService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Attendance stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Attendance");
  };
}

export const attendanceController = new AttendanceController();
