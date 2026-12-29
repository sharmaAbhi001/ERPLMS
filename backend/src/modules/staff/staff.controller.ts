import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { staffService } from "./staff.service";

/**
 * HTTP adapter layer for Staff.
 */
export class StaffController {
  constructor(private readonly service = staffService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Staff stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Staff");
  };
}

export const staffController = new StaffController();
