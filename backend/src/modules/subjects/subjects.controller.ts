import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { subjectsService } from "./subjects.service";

/**
 * HTTP adapter layer for Subjects.
 */
export class SubjectsController {
  constructor(private readonly service = subjectsService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Subjects stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Subjects");
  };
}

export const subjectsController = new SubjectsController();
