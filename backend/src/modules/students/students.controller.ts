import type { Request, Response } from "express";
import { sendSuccess } from "../../common";
import { parseId } from "../../common/schoolAccess";
import {
  admitSchema,
  bulkPromoteSchema,
  enrollSchema,
  patchEnrollmentSchema,
  promoteSchema,
  studentCreateSchema,
  studentsService,
} from "./students.service";

/**
 * HTTP adapter layer for Students.
 */
export class StudentsController {
  constructor(private readonly service = studentsService) {}

  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    const academicYearId = req.query.academicYearId
      ? Number(req.query.academicYearId)
      : undefined;
    const data = await this.service.list(req.user!, schoolId, academicYearId);
    return sendSuccess(res, data, "Students");
  };

  create = async (req: Request, res: Response) => {
    const body = studentCreateSchema.parse(req.body);
    const data = await this.service.createProfile(req.user!, body);
    return sendSuccess(res, data, "Student created", 201);
  };

  admit = async (req: Request, res: Response) => {
    const body = admitSchema.parse(req.body);
    const data = await this.service.admit(req.user!, body);
    return sendSuccess(res, data, "Student admitted", 201);
  };

  get = async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const data = await this.service.get(req.user!, id);
    return sendSuccess(res, data, "Student");
  };

  get360 = async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const academicYearId = req.query.academicYearId ? Number(req.query.academicYearId) : undefined;
    const data = await this.service.get360(req.user!, id, academicYearId);
    return sendSuccess(res, data, "Student 360");
  };

  enroll = async (req: Request, res: Response) => {
    const body = enrollSchema.parse(req.body);
    const data = await this.service.enroll(req.user!, body);
    return sendSuccess(res, data, "Student enrolled", 201);
  };

  promote = async (req: Request, res: Response) => {
    const body = promoteSchema.parse(req.body);
    const data = await this.service.promote(req.user!, body);
    return sendSuccess(res, data, "Students promoted", 201);
  };

  bulkPromote = async (req: Request, res: Response) => {
    const body = bulkPromoteSchema.parse(req.body);
    const data = await this.service.bulkPromote(req.user!, body);
    return sendSuccess(res, data, "Students bulk promoted", 201);
  };

  patchEnrollment = async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const body = patchEnrollmentSchema.parse(req.body);
    const data = await this.service.patchEnrollment(req.user!, id, body);
    return sendSuccess(res, data, "Enrollment updated");
  };
}

export const studentsController = new StudentsController();
