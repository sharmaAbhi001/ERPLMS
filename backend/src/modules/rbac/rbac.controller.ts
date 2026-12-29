import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { rbacService } from "./rbac.service";

/**
 * HTTP adapter layer for RBAC.
 */
export class RbacController {
  constructor(private readonly service = rbacService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "RBAC stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "RBAC");
  };
}

export const rbacController = new RbacController();
