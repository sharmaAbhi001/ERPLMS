import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Request, Response } from "express";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { AppError, asyncHandler, authenticate, requireModule, requirePermission, sendSuccess, writeAuditLog } from "../../common";
import { assertSchoolAccess, assertStudentReadable } from "../../common/schoolAccess";
import { config } from "../../config";
import { prisma } from "../../infrastructure/prisma/prisma.client";

/** Birth certificates, mark sheets and similar papers of one student. */
const root = path.resolve(process.cwd(), config.uploadDir, "documents");
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } });

/** The type is read from the file itself; the name and header sent by the browser can be anything. */
export function detectType(bytes: Buffer): { mime: string; ext: string } | null {
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { mime: "image/jpeg", ext: "jpg" };
  return null;
}

const uploadOne = (req: Request, res: Response, next: (err?: unknown) => void) =>
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      return next(new AppError(err.code === "LIMIT_FILE_SIZE" ? "The file is larger than 5 MB" : "The file could not be read", 400));
    }
    next(err);
  });

const DOC_TYPES = ["BIRTH_CERTIFICATE", "ID_PROOF", "MARK_SHEET", "TRANSFER_CERTIFICATE", "MEDICAL", "PHOTO", "OTHER"] as const;
const bodySchema = z.object({
  studentId: z.coerce.number().int().positive(),
  title: z.string().trim().min(1, "Give the paper a name").max(120),
  docType: z.enum(DOC_TYPES),
});

class DocumentsController {
  private async readable(req: Request, studentId: number) {
    const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, schoolId: true } });
    if (!student) throw new AppError("Student not found", 404);
    await assertSchoolAccess(req.user!, student.schoolId);
    await assertStudentReadable(req.user!, student.schoolId, student.id, ["school.students.read"]);
    return student;
  }

  list = async (req: Request, res: Response) => {
    const student = await this.readable(req, z.coerce.number().int().positive().parse(req.query.studentId));
    const data = await prisma.studentDocument.findMany({
      where: { studentId: student.id },
      select: { id: true, title: true, docType: true, mimeType: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    return sendSuccess(res, data, "Documents");
  };

  create = async (req: Request, res: Response) => {
    if (!req.file) throw new AppError("Choose a file", 400);
    const body = bodySchema.parse(req.body);
    const type = detectType(req.file.buffer);
    if (!type) throw new AppError("Only PDF, JPG and PNG files can be added", 400);
    const student = await this.readable(req, body.studentId);
    const relative = path.join(String(student.schoolId), `${randomUUID()}.${type.ext}`);
    const full = path.join(root, relative);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, req.file.buffer, { flag: "wx" });
    try {
      const doc = await prisma.studentDocument.create({
        data: { schoolId: student.schoolId, studentId: student.id, title: body.title, docType: body.docType, filePath: relative.replace(/\\/g, "/"), mimeType: type.mime, uploadedBy: req.user!.id },
        select: { id: true, title: true, docType: true, mimeType: true, createdAt: true },
      });
      return sendSuccess(res, doc, "Document added", 201);
    } catch (error) {
      await fs.rm(full, { force: true });
      throw error;
    }
  };

  private async find(req: Request) {
    const doc = await prisma.studentDocument.findUnique({ where: { id: z.coerce.number().int().positive().parse(req.params.id) } });
    if (!doc) throw new AppError("Document not found", 404);
    await this.readable(req, doc.studentId);
    const full = path.resolve(root, doc.filePath);
    // Older rows or a bad path must never reach a file outside this folder.
    if (!full.startsWith(root + path.sep)) throw new AppError("This file is no longer available", 404);
    return { doc, full };
  }

  file = async (req: Request, res: Response) => {
    const { doc, full } = await this.find(req);
    const bytes = await fs.readFile(full).catch(() => null);
    if (!bytes) throw new AppError("This file is no longer available", 404);
    const name = `${doc.title.replace(/[^\w .-]/g, "").trim() || "document"}${path.extname(full)}`;
    res.setHeader("Content-Type", doc.mimeType ?? "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.setHeader("Cache-Control", "private, no-store");
    return res.send(bytes);
  };

  remove = async (req: Request, res: Response) => {
    const { doc, full } = await this.find(req);
    await prisma.studentDocument.delete({ where: { id: doc.id } });
    await fs.rm(full, { force: true });
    await writeAuditLog({
      action: "STUDENT_DOCUMENT_DELETED",
      entityType: "StudentDocument",
      entityId: doc.id,
      userId: req.user!.id,
      organizationId: req.user!.organizationId,
      metadata: { schoolId: doc.schoolId, studentId: doc.studentId, title: doc.title },
    });
    return sendSuccess(res, { id: doc.id }, "Document deleted");
  };
}

const c = new DocumentsController();
const router = Router();
const manage = [authenticate, requirePermission("school.students.manage"), requireModule("STUDENTS")] as const;
router.get("/", authenticate, asyncHandler(c.list));
router.post("/", ...manage, uploadOne, asyncHandler(c.create));
router.get("/:id/file", authenticate, asyncHandler(c.file));
router.delete("/:id", ...manage, asyncHandler(c.remove));

export const documentsRoutes = router;
