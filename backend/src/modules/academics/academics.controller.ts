import type { Request, Response } from "express";
import { sendSuccess } from "../../common";
import { academicsService } from "./academics.service";
import { z } from "zod";

export class AcademicsController {
  listSessions = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const data = await academicsService.listSessions(req.user!, schoolId);
    return sendSuccess(res, data, "Academic sessions");
  };

  getSession = async (req: Request, res: Response) => {
    const data = await academicsService.getSession(req.user!, Number(req.params.id));
    return sendSuccess(res, data, "Academic session");
  };

  createSession = async (req: Request, res: Response) => {
    const data = await academicsService.createSession(req.user!, req.body);
    return sendSuccess(res, data, "Academic session created", 201);
  };

  updateSessionStatus = async (req: Request, res: Response) => {
    const status = z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).parse(req.body.status);
    const data = await academicsService.updateSessionStatus(
      req.user!,
      Number(req.params.id),
      status,
    );
    return sendSuccess(res, data, "Academic session status updated");
  };

  listTerms = async (req: Request, res: Response) => {
    const data = await academicsService.listTerms(
      req.user!,
      Number(req.query.academicYearId),
    );
    return sendSuccess(res, data, "Terms");
  };

  createTerm = async (req: Request, res: Response) => {
    const data = await academicsService.createTerm(req.user!, req.body);
    return sendSuccess(res, data, "Term created", 201);
  };

  listClasses = async (req: Request, res: Response) => {
    const data = await academicsService.listClasses(req.user!, Number(req.query.schoolId));
    return sendSuccess(res, data, "Classes");
  };

  createClass = async (req: Request, res: Response) => {
    const data = await academicsService.createClass(req.user!, req.body);
    return sendSuccess(res, data, "Class created", 201);
  };

  createSection = async (req: Request, res: Response) => {
    const data = await academicsService.createSection(req.user!, req.body);
    return sendSuccess(res, data, "Section created", 201);
  };
}

export const academicsController = new AcademicsController();
