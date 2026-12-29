import type { Request, Response } from "express";
import { sendSuccess } from "../../common";
import { schoolsService } from "./schools.service";

export class SchoolsController {
  list = async (req: Request, res: Response) => {
    const data = await schoolsService.listForUser(req.user!);
    return sendSuccess(res, data, "Schools");
  };

  get = async (req: Request, res: Response) => {
    const data = await schoolsService.getById(req.user!, Number(req.params.id));
    return sendSuccess(res, data, "School");
  };

  create = async (req: Request, res: Response) => {
    const data = await schoolsService.create(req.user!, req.body);
    return sendSuccess(res, data, "School created", 201);
  };

  update = async (req: Request, res: Response) => {
    const data = await schoolsService.update(req.user!, Number(req.params.id), req.body);
    return sendSuccess(res, data, "School updated");
  };
}

export const schoolsController = new SchoolsController();
