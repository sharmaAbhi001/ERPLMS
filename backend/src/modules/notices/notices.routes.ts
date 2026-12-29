import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireModule,
  sendSuccess,
  AppError,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { emitDomainEvent } from "../../common/events";

class NoticesController {
  list = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const canManage = req.user!.isSuperAdmin || req.user!.permissions.includes("school.communication.manage");
    const data = await prisma.notice.findMany({
      where: {
        schoolId,
        ...(req.query.academicYearId ? { academicYearId: Number(req.query.academicYearId) } : {}),
        ...(canManage ? {} : { publishedAt: { not: null } }),
      },
      include: { createdBy: { select: { emailId: true } } },
      orderBy: { createdAt: "desc" },
    });
    return sendSuccess(res, data, "Notices");
  };

  create = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        academicYearId: z.number().int().positive().optional().nullable(),
        classId: z.number().int().positive().optional().nullable(),
        sectionId: z.number().int().positive().optional().nullable(),
        title: z.string().min(1),
        body: z.string().min(1),
        publish: z.boolean().optional(),
      })
      .parse(req.body);
    const noticeSchool = await assertSchoolAccess(req.user!, body.schoolId);
    const notice = await prisma.notice.create({
      data: {
        schoolId: body.schoolId,
        academicYearId: body.academicYearId ?? null,
        classId: body.classId ?? null,
        sectionId: body.sectionId ?? null,
        title: body.title,
        body: body.body,
        publishedAt: body.publish === false ? null : new Date(),
        createdByUserId: req.user!.id,
      },
    });

    const members = await prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { schoolId: body.schoolId },
          { organizationId: noticeSchool.organizationId, schoolId: null },
        ],
      },
      select: { id: true },
    });
    if (notice.publishedAt && members.length) {
      await prisma.appNotification.createMany({
        data: members.map((m) => ({
          userId: m.id,
          schoolId: body.schoolId,
          title: body.title,
          body: body.body.slice(0, 240),
          type: "NOTICE",
          linkUrl: `/notices/${notice.id}`,
        })),
      });
    }
    await emitDomainEvent({
      eventType: "NoticePublished",
      schoolId: body.schoolId,
      academicYearId: body.academicYearId,
      actorId: req.user!.id,
      entityType: "Notice",
      entityId: notice.id,
    });
    return sendSuccess(res, notice, "Notice created", 201);
  };

  inbox = async (req: Request, res: Response) => {
    const data = await prisma.appNotification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return sendSuccess(res, data, "Inbox");
  };

  markRead = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const row = await prisma.appNotification.findFirst({ where: { id, userId: req.user!.id } });
    if (!row) throw new AppError("Notification not found", 404);
    const data = await prisma.appNotification.update({ where: { id }, data: { isRead: true } });
    return sendSuccess(res, data, "Read");
  };
}

const c = new NoticesController();
const router = Router();
router.get(
  "/",
  authenticate,
  requirePermission("school.communication.read"),
  requireModule("COMMUNICATION"),
  asyncHandler(c.list),
);
router.post(
  "/",
  authenticate,
  requirePermission("school.communication.manage"),
  requireModule("COMMUNICATION"),
  asyncHandler(c.create),
);
router.get("/inbox", authenticate, asyncHandler(c.inbox));
router.patch("/inbox/:id/read", authenticate, asyncHandler(c.markRead));

export const noticesRoutes = router;
