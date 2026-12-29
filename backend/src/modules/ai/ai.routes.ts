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
import { config } from "../../config";

import {
  SCOPES,
  hasAnyAccess,
  resolveSectionScope,
  sectionWhere,
  type SectionScope,
} from "../../common/sectionScope";

class AiController {
  async meter(schoolId: number, organizationId: number | null, userId: number, agent: string, tokens = 0) {
    const periodKey = new Date().toISOString().slice(0, 7);
    if (organizationId) {
      const existing = await prisma.usageMeter.findUnique({
        where: {
          organizationId_schoolId_meterKey_periodKey: {
            organizationId,
            schoolId,
            meterKey: "AI_REQUESTS",
            periodKey,
          },
        },
      });
      if (existing && existing.limit != null && existing.used >= existing.limit) {
        throw new AppError("AI usage limit reached for this period", 429);
      }
      await prisma.usageMeter.upsert({
        where: {
          organizationId_schoolId_meterKey_periodKey: {
            organizationId,
            schoolId,
            meterKey: "AI_REQUESTS",
            periodKey,
          },
        },
        create: { organizationId, schoolId, meterKey: "AI_REQUESTS", periodKey, used: 1, limit: 5000 },
        update: { used: { increment: 1 } },
      });
    }
    await prisma.aiUsage.create({
      data: {
        organizationId,
        schoolId,
        userId,
        agent,
        promptTokens: tokens,
        completionTokens: 0,
      },
    });
  }

  ask = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        academicYearId: z.number().int().positive().optional(),
        agent: z.enum(["principal", "teacher", "parent", "student"]).default("principal"),
        question: z.string().min(1),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const school = await prisma.school.findUnique({ where: { id: body.schoolId } });
    const user = req.user!;

    // The assistant only ever sees what the caller could see on screen: a teacher's
    // context is their own sections, and fees only when they hold a fee scope.
    const peopleScope: SectionScope = hasAnyAccess(user, SCOPES.studentsRead)
      ? await resolveSectionScope(user, body.schoolId, SCOPES.studentsRead, body.academicYearId)
      : { all: false, sections: [] };
    const feeScope = hasAnyAccess(user, SCOPES.feesRead)
      ? await resolveSectionScope(user, body.schoolId, SCOPES.feesRead, body.academicYearId)
      : null;
    const peopleWhere = sectionWhere(peopleScope, { withYear: !peopleScope.all });

    const [students, dues, attendance] = await Promise.all([
      prisma.studentEnrollment.count({
        where: {
          schoolId: body.schoolId,
          status: "ACTIVE",
          ...(body.academicYearId ? { academicYearId: body.academicYearId } : {}),
          ...peopleWhere,
        },
      }),
      feeScope
        ? prisma.feeDue.findMany({
            where: {
              schoolId: body.schoolId,
              ...(feeScope.all ? {} : { studentEnrollment: sectionWhere(feeScope, { withYear: true }) }),
            },
            select: { amountDue: true, amountPaid: true, concessionAmount: true, status: true },
            take: 2000,
          })
        : Promise.resolve(null),
      prisma.attendanceRow.findMany({
        where: { attendanceSession: { schoolId: body.schoolId, ...peopleWhere } },
        select: { status: true },
        take: 3000,
      }),
    ]);
    const outstanding = (dues ?? []).reduce(
      (s, d) => s + Math.max(0, Number(d.amountDue) - Number(d.amountPaid) - Number(d.concessionAmount)),
      0,
    );
    const present = attendance.filter((a) => a.status === "PRESENT").length;
    const attendancePct = attendance.length ? Math.round((present / attendance.length) * 100) : null;

    const reach = peopleScope.all ? "the whole school" : "your assigned classes";
    const feeText = dues ? ` Fee outstanding: ₹${Math.round(outstanding)}.` : "";
    const context = `School ${school?.schoolName}, ${reach}. Active students: ${students}.${feeText} Attendance: ${attendancePct ?? "n/a"}%.`;

    let answer = dues
      ? `${context}\n\nI can summarise this without an LLM key. Outstanding fees are ₹${Math.round(outstanding).toLocaleString("en-IN")} and attendance is ${attendancePct ?? "unknown"}%. Follow up classes with high dues, and mark any missing attendance.`
      : `${context}\n\nI can summarise this without an LLM key. Attendance for ${reach} is ${attendancePct ?? "unknown"}% across ${students} students. Mark any missing attendance today.`;

    if (config.openaiApiKey) {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.openaiApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content: `You are the ${body.agent} assistant for an Indian K-12 school ERP. Use only the provided context. Be concise, practical, and rupee-aware. Never invent student names.`,
            },
            { role: "user", content: `Context:\n${context}\n\nQuestion: ${body.question}` },
          ],
        }),
      });
      if (r.ok) {
        const json = (await r.json()) as { choices?: { message?: { content?: string } }[] };
        answer = json.choices?.[0]?.message?.content ?? answer;
      }
    }

    await this.meter(body.schoolId, school?.organizationId ?? null, req.user!.id, body.agent);
    return sendSuccess(res, { answer, context }, "AI response");
  };

  usage = async (req: Request, res: Response) => {
    const schoolId = Number(req.query.schoolId);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.aiUsage.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return sendSuccess(res, data, "AI usage");
  };
}

const c = new AiController();
const router = Router();
router.post(
  "/ask",
  authenticate,
  requireModule("AI"),
  requirePermission("school.ai.use"),
  asyncHandler(c.ask),
);
router.get(
  "/usage",
  authenticate,
  requireModule("AI"),
  requirePermission("school.ai.use"),
  asyncHandler(c.usage),
);

export const aiRoutes = router;
