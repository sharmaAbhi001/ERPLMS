import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { timetableService } from "./timetable.service";

/**
 * HTTP adapter layer for Timetable.
 */
export class TimetableController {
  constructor(private readonly service = timetableService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Timetable stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Timetable");
  };
}

export const timetableController = new TimetableController();
