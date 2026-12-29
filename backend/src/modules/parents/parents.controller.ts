import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { parentsService } from "./parents.service";

/**
 * HTTP adapter layer for Parents.
 */
export class ParentsController {
  constructor(private readonly service = parentsService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Parents stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Parents");
  };
}

export const parentsController = new ParentsController();
