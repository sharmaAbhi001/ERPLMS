import type { Request, Response } from "express";
import { sendNotImplemented, sendSuccess } from "../../common";
import { plansService } from "./plans.service";

/**
 * HTTP adapter layer for Plans.
 */
export class PlansController {
  constructor(private readonly service = plansService) {}

  list = async (_req: Request, res: Response) => {
    const data = await this.service.listStub();
    return sendSuccess(res, data, "Plans stub list");
  };

  notImplemented = async (_req: Request, res: Response) => {
    return sendNotImplemented(res, "Plans");
  };
}

export const plansController = new PlansController();
