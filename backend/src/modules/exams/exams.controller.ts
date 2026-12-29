import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { examsService } from "./exams.service";

/**
 * HTTP adapter layer for Exams.
 */
export class ExamsController {
  constructor(private readonly service = examsService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Exams stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Exams");
  };
}

export const examsController = new ExamsController();
