import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { usersService } from "./users.service";

/**
 * HTTP adapter layer for Users.
 */
export class UsersController {
  constructor(private readonly service = usersService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Users stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Users");
  };
}

export const usersController = new UsersController();
