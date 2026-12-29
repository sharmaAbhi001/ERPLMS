import fs from "node:fs";
import path from "node:path";
import multer from "multer";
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
import { config } from "../../config";
import { commitSchema, importsService } from "./imports.service";
import type { ImportEntityType } from "../../generated/prisma";

const uploadDir = path.resolve(process.cwd(), config.uploadDir, "imports");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 20 * 1024 * 1024 },
});

const router = Router();

router.get(
  "/template",
  authenticate,
  requirePermission("school.import.manage"),
  asyncHandler(async (req, res) => {
    const entity = String(req.query.entityType ?? "STUDENTS");
    const csv = importsService.templateCsv(entity);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${entity.toLowerCase()}-template.csv"`);
    res.send("\uFEFF" + csv);
  }),
);

router.get(
  "/",
  authenticate,
  requirePermission("school.import.manage"),
  requireModule("IMPORT"),
  asyncHandler(async (req, res) => {
    const schoolId = Number(req.query.schoolId);
    const data = await importsService.list(req.user!, schoolId);
    return sendSuccess(res, data, "Import jobs");
  }),
);

router.post(
  "/",
  authenticate,
  requirePermission("school.import.manage"),
  requireModule("IMPORT"),
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError("File is required", 400);
    const schoolId = Number(req.body.schoolId);
    const academicYearId = req.body.academicYearId ? Number(req.body.academicYearId) : undefined;
    const entityType = (req.body.entityType ?? "STUDENTS") as ImportEntityType;
    const job = await importsService.createJob(req.user!, {
      schoolId,
      academicYearId,
      entityType,
      file: req.file,
    });
    const parsed = await importsService.parse(req.user!, job.id);
    return sendSuccess(res, parsed, "File uploaded and parsed", 201);
  }),
);

router.get(
  "/:id",
  authenticate,
  requirePermission("school.import.manage"),
  asyncHandler(async (req, res) => {
    const data = await importsService.get(req.user!, Number(req.params.id));
    return sendSuccess(res, data, "Import job");
  }),
);

/**
 * Download the raw uploaded file for a job. This replaces the old static mount over
 * UPLOAD_DIR: the job lookup pins the file to a school the caller can actually reach,
 * so a filename is no longer a bearer token for another tenant's student data.
 */
router.get(
  "/:id/file",
  authenticate,
  requirePermission("school.import.manage"),
  requireModule("IMPORT"),
  asyncHandler(async (req, res) => {
    const job = await importsService.get(req.user!, Number(req.params.id));
    const root = path.resolve(process.cwd(), config.uploadDir, "imports");
    const resolved = path.resolve(job.filePath);
    // The path comes from our own multer dest, but resolve-and-verify keeps a bad
    // row in the table from turning into an arbitrary-file read.
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      throw new AppError("Import file is no longer available", 404);
    }
    if (!fs.existsSync(resolved)) {
      throw new AppError("Import file is no longer available", 404);
    }
    res.setHeader("Content-Type", job.mimeType || "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${path.basename(job.fileName).replace(/"/g, "")}"`,
    );
    return res.sendFile(resolved);
  }),
);

router.post(
  "/:id/map",
  authenticate,
  requirePermission("school.import.manage"),
  asyncHandler(async (req, res) => {
    const body = z.object({ columnMap: z.record(z.string()) }).parse(req.body);
    const data = await importsService.mapColumns(req.user!, Number(req.params.id), body.columnMap);
    return sendSuccess(res, data, "Columns mapped");
  }),
);

router.post(
  "/:id/validate",
  authenticate,
  requirePermission("school.import.manage"),
  asyncHandler(async (req, res) => {
    const data = await importsService.validate(req.user!, Number(req.params.id));
    return sendSuccess(res, data, "Validated");
  }),
);

router.patch(
  "/:id/rows/:rowId",
  authenticate,
  requirePermission("school.import.manage"),
  asyncHandler(async (req, res) => {
    const body = z.object({ mapped: z.record(z.string()) }).parse(req.body);
    const data = await importsService.updateRow(
      req.user!,
      Number(req.params.id),
      Number(req.params.rowId),
      body.mapped,
    );
    return sendSuccess(res, data, "Row updated");
  }),
);

router.post(
  "/:id/commit",
  authenticate,
  requirePermission("school.import.manage"),
  asyncHandler(async (req, res) => {
    const options = commitSchema.parse(req.body ?? {});
    const data = await importsService.commit(req.user!, Number(req.params.id), options);
    return sendSuccess(res, data, "Import committed");
  }),
);

router.post(
  "/:id/rollback",
  authenticate,
  requirePermission("school.import.manage"),
  asyncHandler(async (req, res) => {
    const data = await importsService.rollback(req.user!, Number(req.params.id));
    return sendSuccess(res, data, "Import rolled back");
  }),
);

export const importsRoutes = router;
