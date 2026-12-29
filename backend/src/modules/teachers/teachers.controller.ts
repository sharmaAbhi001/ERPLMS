import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { teachersService } from "./teachers.service";

/**
 * HTTP adapter layer for Teachers.
 */
export class TeachersController {
  constructor(private readonly service = teachersService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Teachers stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Teachers");
  };
}

export const teachersController = new TeachersController();
