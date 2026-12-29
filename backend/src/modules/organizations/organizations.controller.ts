import type { Request, Response } from "express";
import { sendSuccess } from "../../common";
import { organizationsService } from "./organizations.service";
import { z } from "zod";

export class OrganizationsController {
  list = async (_req: Request, res: Response) => {
    const data = await organizationsService.listForSuperAdmin();
    return sendSuccess(res, data, "Organizations");
  };

  publicBySlug = async (req: Request, res: Response) => {
    const data = await organizationsService.getPublicBySlug(req.params.slug);
    return sendSuccess(res, data, "Organization branding");
  };

  createOwner = async (req: Request, res: Response) => {
    const data = await organizationsService.createOrgOwner(req.user!, req.body);
    return sendSuccess(res, data, "Organization owner created", 201);
  };

  setStatus = async (req: Request, res: Response) => {
    const status = z.enum(["ACTIVE", "SUSPENDED"]).parse(req.body.status);
    const id = Number(req.params.id);
    const data = await organizationsService.setStatus(req.user!, id, status);
    return sendSuccess(res, data, "Organization status updated");
  };

  mine = async (req: Request, res: Response) => {
    const data = await organizationsService.getMine(req.user!);
    return sendSuccess(res, data, "My organization");
  };

  listMembers = async (req: Request, res: Response) => {
    const data = await organizationsService.listMembers(req.user!);
    return sendSuccess(res, data, "Organization members");
  };

  listUsers = async (req: Request, res: Response) => {
    const q = z
      .object({
        page: z.coerce.number().int().positive().optional(),
        pageSize: z.coerce.number().int().positive().max(100).optional(),
        q: z.string().optional(),
        role: z.string().optional(),
        /** "staff" leaves out students and parents. */
        kind: z.enum(["staff"]).optional(),
        schoolId: z.coerce.number().int().positive().optional(),
        status: z.enum(["active", "inactive", "all"]).optional(),
      })
      .parse(req.query);
    const data = await organizationsService.listUsers(req.user!, q);
    return sendSuccess(res, data, "Organization users");
  };

  userStats = async (req: Request, res: Response) => {
    const data = await organizationsService.userStats(req.user!);
    return sendSuccess(res, data, "Organization user stats");
  };

  deactivateUser = async (req: Request, res: Response) => {
    const data = await organizationsService.deactivateUser(
      req.user!,
      Number(req.params.userId),
    );
    return sendSuccess(res, data, "User deactivated");
  };

  reactivateUser = async (req: Request, res: Response) => {
    const data = await organizationsService.reactivateUser(
      req.user!,
      Number(req.params.userId),
    );
    return sendSuccess(res, data, "User reactivated");
  };

  createStaff = async (req: Request, res: Response) => {
    const data = await organizationsService.createStaff(req.user!, req.body);
    return sendSuccess(res, data, "Staff created", 201);
  };

  assignRole = async (req: Request, res: Response) => {
    const memberUserId = Number(req.params.userId);
    const roleCode = z.string().parse(req.body.roleCode);
    const data = await organizationsService.assignRole(req.user!, memberUserId, roleCode);
    return sendSuccess(res, data, "Role assigned");
  };
}

export const organizationsController = new OrganizationsController();
