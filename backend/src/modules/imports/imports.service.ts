import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import * as XLSX from "xlsx";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { AppError } from "../../common/AppError";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { emitDomainEvent } from "../../common/events";
import { hashPassword } from "../../common/password";
import { schoolScopeKey } from "../../common/rbac";
import { config } from "../../config";
import type { AuthUser } from "../../types/express";
import type { ImportEntityType, ImportRowStatus } from "../../generated/prisma";
import { feesService } from "../fees/fees.service";
import {
  cacheInvalidate,
  cacheKeys,
  invalidateSchoolDashboards,
  invalidateStudentRoster,
} from "../../infrastructure/cache";

const FIELD_ALIASES: Record<string, string[]> = {
  firstName: ["first name", "firstname", "student first name", "naam", "name", "student name"],
  lastName: ["last name", "lastname", "surname", "family name"],
  admissionNumber: ["admission no", "admission number", "adm no", "admission"],
  rollNumber: ["roll", "roll no", "roll number", "class roll"],
  className: ["class", "grade", "standard", "class name"],
  sectionName: ["section", "sec", "section name"],
  gender: ["gender", "sex"],
  dateOfBirth: ["dob", "date of birth", "birth date", "birthday"],
  email: ["email", "e-mail", "student email"],
  phoneNumber: ["phone", "mobile", "contact", "phone number"],
  fatherName: ["father", "father name", "father's name"],
  motherName: ["mother", "mother name"],
  guardianPhoneNumber: ["guardian phone", "parent phone", "father phone"],
  guardianEmail: ["guardian email", "parent email"],
  aadhaarLast4: ["aadhaar", "aadhar", "uid last 4"],
};

export const STUDENT_FIELDS = Object.keys(FIELD_ALIASES);

function normalizeHeader(h: string) {
  return h.trim().toLowerCase().replace(/[_/]+/g, " ").replace(/\s+/g, " ");
}

export function suggestColumnMap(headers: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const used = new Set<string>();
  for (const header of headers) {
    const n = normalizeHeader(header);
    for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
      if (used.has(field)) continue;
      if (aliases.includes(n) || n === field.toLowerCase()) {
        map[header] = field;
        used.add(field);
        break;
      }
    }
  }
  return map;
}

function parseTabular(filePath: string, mime?: string | null): { headers: string[]; rows: Record<string, string>[] } {
  const ext = path.extname(filePath).toLowerCase();
  const isCsv = ext === ".csv" || mime?.includes("csv");
  if (isCsv) {
    const text = fs.readFileSync(filePath, "utf8");
    const wb = XLSX.read(text, { type: "string" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    const headers = json[0] ? Object.keys(json[0]) : [];
    const rows = json.map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "").trim()])),
    );
    return { headers, rows };
  }
  const wb = XLSX.readFile(filePath);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const headers = json[0] ? Object.keys(json[0]) : [];
  const rows = json.map((r) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "").trim()])),
  );
  return { headers, rows };
}

async function extractWithVision(filePath: string, mime?: string | null) {
  const key = config.openaiApiKey || config.geminiApiKey;
  if (!key) {
    throw new AppError(
      "Scanned PDF/image import needs OPENAI_API_KEY or GEMINI_API_KEY. Use CSV/Excel, or set a vision key.",
      400,
    );
  }
  const buf = fs.readFileSync(filePath);
  const b64 = buf.toString("base64");
  const mimeType = mime || "application/octet-stream";

  if (config.openaiApiKey) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Extract a school register table as JSON {headers: string[], rows: object[]}. Use English keys like firstName, lastName, className, sectionName, rollNumber, admissionNumber, gender, dateOfBirth, fatherName, phoneNumber. Empty string if unknown. Never invent admission numbers.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Extract all student rows from this register image/PDF page." },
              { type: "image_url", image_url: { url: `data:${mimeType};base64,${b64}` } },
            ],
          },
        ],
      }),
    });
    if (!res.ok) throw new AppError(`Vision OCR failed: ${res.status}`, 502);
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { total_tokens?: number } };
    const parsed = JSON.parse(json.choices?.[0]?.message?.content || "{}") as {
      headers?: string[];
      rows?: Record<string, string>[];
    };
    return {
      headers: parsed.headers ?? (parsed.rows?.[0] ? Object.keys(parsed.rows[0]) : []),
      rows: (parsed.rows ?? []).map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")])),
      ),
      tokens: json.usage?.total_tokens ?? 0,
    };
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${config.geminiApiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: "Extract school register as JSON {headers, rows}. Keys: firstName, lastName, className, sectionName, rollNumber, admissionNumber, gender, dateOfBirth, fatherName, phoneNumber.",
              },
              { inline_data: { mime_type: mimeType, data: b64 } },
            ],
          },
        ],
      }),
    },
  );
  if (!res.ok) throw new AppError(`Gemini OCR failed: ${res.status}`, 502);
  const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  const cleaned = text.replace(/```json|```/g, "").trim();
  const parsed = JSON.parse(cleaned) as { headers?: string[]; rows?: Record<string, string>[] };
  return {
    headers: parsed.headers ?? (parsed.rows?.[0] ? Object.keys(parsed.rows[0]) : []),
    rows: parsed.rows ?? [],
    tokens: 0,
  };
}

function applyMap(raw: Record<string, string>, columnMap: Record<string, string>) {
  const mapped: Record<string, string> = {};
  for (const [header, field] of Object.entries(columnMap)) {
    if (!field) continue;
    mapped[field] = raw[header] ?? "";
  }
  return mapped;
}

function splitName(full: string) {
  const parts = full.trim().split(/\s+/);
  if (parts.length <= 1) return { firstName: full.trim() || "Student", lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export class ImportsService {
  templateCsv(entityType: string) {
    if (entityType === "STUDENTS") {
      return [
        "admissionNumber,firstName,lastName,gender,dateOfBirth,className,sectionName,rollNumber,email,phoneNumber,fatherName,motherName,guardianPhoneNumber,guardianEmail",
        "ADM001,Aarav,Sharma,Male,2014-05-12,Class 5,A,1,aarav@school.local,9876543210,Rakesh Sharma,Neha Sharma,9876543211,parent@school.local",
      ].join("\n");
    }
    if (entityType === "TEACHERS") {
      return "firstName,lastName,email,phoneNumber,designation\nPriya,Iyer,priya@school.local,9876500001,Teacher";
    }
    return "name,code\nClass 1,C1";
  }

  async createJob(user: AuthUser, input: {
    schoolId: number;
    academicYearId?: number;
    entityType: ImportEntityType;
    file: { path: string; originalname: string; mimetype: string };
  }) {
    await assertSchoolAccess(user, input.schoolId);
    return prisma.importJob.create({
      data: {
        schoolId: input.schoolId,
        academicYearId: input.academicYearId ?? null,
        entityType: input.entityType,
        status: "UPLOADED",
        fileName: input.file.originalname,
        filePath: input.file.path,
        mimeType: input.file.mimetype,
        createdByUserId: user.id,
      },
    });
  }

  async parse(user: AuthUser, jobId: number) {
    const job = await prisma.importJob.findUnique({ where: { id: jobId } });
    if (!job) throw new AppError("Import job not found", 404);
    await assertSchoolAccess(user, job.schoolId);

    const ext = path.extname(job.fileName).toLowerCase();
    const scanned = [".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff"].includes(ext) ||
      (ext === ".pdf" && (job.mimeType?.includes("image") ?? false));

    let headers: string[] = [];
    let rows: Record<string, string>[] = [];
    let tokens = 0;

    try {
      if (scanned || (ext === ".pdf" && config.openaiApiKey)) {
        try {
          const extracted = await extractWithVision(job.filePath, job.mimeType);
          headers = extracted.headers;
          rows = extracted.rows;
          tokens = extracted.tokens;
        } catch (err) {
          if (ext === ".pdf") {
            const tabular = parseTabular(job.filePath.replace(/\.pdf$/i, ".xlsx"), "text/csv");
            headers = tabular.headers;
            rows = tabular.rows;
          } else {
            throw err;
          }
        }
      } else {
        const tabular = parseTabular(job.filePath, job.mimeType);
        headers = tabular.headers;
        rows = tabular.rows;
      }
    } catch (err) {
      if (ext === ".pdf") {
        const extracted = await extractWithVision(job.filePath, job.mimeType || "application/pdf");
        headers = extracted.headers;
        rows = extracted.rows;
        tokens = extracted.tokens;
      } else {
        await prisma.importJob.update({
          where: { id: jobId },
          data: { status: "FAILED", errorMessage: err instanceof Error ? err.message : "Parse failed" },
        });
        throw err;
      }
    }

    const columnMap = suggestColumnMap(headers);
    await prisma.$transaction(async (tx) => {
      await tx.importJobRow.deleteMany({ where: { importJobId: jobId } });
      await tx.importJob.update({
        where: { id: jobId },
        data: { status: "MAPPING", columnMap, tokenUsage: tokens },
      });
      if (rows.length) {
        await tx.importJobRow.createMany({
          data: rows.map((raw, i) => ({
            importJobId: jobId,
            rowIndex: i,
            raw,
            mapped: applyMap(raw, columnMap),
            status: "OK" as ImportRowStatus,
          })),
        });
      }
    });
    return this.get(user, jobId);
  }

  async mapColumns(user: AuthUser, jobId: number, columnMap: Record<string, string>) {
    const job = await prisma.importJob.findUnique({ where: { id: jobId }, include: { rows: true } });
    if (!job) throw new AppError("Import job not found", 404);
    await assertSchoolAccess(user, job.schoolId);
    await prisma.$transaction(async (tx) => {
      await tx.importJob.update({ where: { id: jobId }, data: { columnMap, status: "PREVIEW" } });
      for (const row of job.rows) {
        const raw = row.raw as Record<string, string>;
        await tx.importJobRow.update({
          where: { id: row.id },
          data: { mapped: applyMap(raw, columnMap) },
        });
      }
    });
    return this.validate(user, jobId);
  }

  async validate(user: AuthUser, jobId: number) {
    const job = await prisma.importJob.findUnique({
      where: { id: jobId },
      include: { rows: { orderBy: { rowIndex: "asc" } } },
    });
    if (!job) throw new AppError("Import job not found", 404);
    await assertSchoolAccess(user, job.schoolId);

    const classes = await prisma.class.findMany({
      where: { schoolId: job.schoolId },
      include: { sections: true },
    });

    for (const row of job.rows) {
      const mapped = (row.mapped ?? {}) as Record<string, string>;
      const issues: string[] = [];
      let firstName = mapped.firstName?.trim();
      const lastName = mapped.lastName?.trim() ?? "";
      if (!firstName && mapped.name) {
        const split = splitName(mapped.name);
        firstName = split.firstName;
      }
      if (!firstName) issues.push("Missing first name");
      if (!mapped.className) issues.push("Missing class");
      const cls = classes.find(
        (c) =>
          c.className.toLowerCase() === (mapped.className ?? "").toLowerCase() ||
          c.classCode.toLowerCase() === (mapped.className ?? "").toLowerCase(),
      );
      if (mapped.className && !cls) issues.push(`Class not found: ${mapped.className} (will create if allowed)`);
      if (mapped.admissionNumber) {
        const dup = await prisma.student.findFirst({
          where: { schoolId: job.schoolId, admissionNumber: mapped.admissionNumber },
        });
        if (dup) issues.push("Admission number already exists");
      }
      const status: ImportRowStatus = issues.some((i) => i.startsWith("Missing"))
        ? "ERROR"
        : issues.length
          ? "WARNING"
          : "OK";
      await prisma.importJobRow.update({
        where: { id: row.id },
        data: { status, issues, mapped: { ...mapped, firstName: firstName ?? mapped.firstName, lastName } },
      });
    }

    await prisma.importJob.update({ where: { id: jobId }, data: { status: "PREVIEW" } });
    return this.get(user, jobId);
  }

  async updateRow(user: AuthUser, jobId: number, rowId: number, mapped: Record<string, string>) {
    const job = await prisma.importJob.findUnique({ where: { id: jobId } });
    if (!job) throw new AppError("Import job not found", 404);
    await assertSchoolAccess(user, job.schoolId);
    const updated = await prisma.importJobRow.updateMany({
      where: { id: rowId, importJobId: jobId },
      data: { mapped, status: "OK", issues: [] },
    });
    if (updated.count === 0) throw new AppError("Import row not found", 404);
    return this.get(user, jobId);
  }

  async commit(user: AuthUser, jobId: number, options: { createMissingClasses?: boolean; createLogins?: boolean }) {
    const job = await prisma.importJob.findUnique({
      where: { id: jobId },
      include: { rows: true },
    });
    if (!job) throw new AppError("Import job not found", 404);
    await assertSchoolAccess(user, job.schoolId);
    if (!job.academicYearId) throw new AppError("Academic year required to commit students", 400);

    const school = await prisma.school.findUnique({ where: { id: job.schoolId } });
    if (!school) throw new AppError("School not found", 404);

    const studentRole = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(job.schoolId, "STUDENT") },
    });
    const parentRole = await prisma.role.findUnique({
      where: { scopeKey: schoolScopeKey(job.schoolId, "PARENT") },
    });

    await prisma.importJob.update({ where: { id: jobId }, data: { status: "COMMITTING", options } });

    const generatedLogins: Array<{ email: string; password: string; role: "STUDENT" | "PARENT" }> = [];
    const createdUserIds: number[] = [];
    const valid = job.rows.filter((r) => r.status !== "ERROR");
    for (const row of valid) {
      const mapped = (row.mapped ?? {}) as Record<string, string>;
      let cls = await prisma.class.findFirst({
        where: {
          schoolId: job.schoolId,
          OR: [
            { className: { equals: mapped.className, mode: "insensitive" } },
            { classCode: { equals: mapped.className, mode: "insensitive" } },
          ],
        },
      });
      if (!cls) {
        if (!options.createMissingClasses) {
          await prisma.importJobRow.update({
            where: { id: row.id },
            data: { status: "ERROR", issues: [`Class missing: ${mapped.className}`] },
          });
          continue;
        }
        const code = (mapped.className || "C").replace(/\s+/g, "").slice(0, 12).toUpperCase();
        cls = await prisma.class.create({
          data: {
            schoolId: job.schoolId,
            className: mapped.className || "Class",
            classCode: `${code}-${jobId}-${row.rowIndex}`.slice(0, 32),
          },
        });
      }
      const sectionName = mapped.sectionName || "A";
      let section = await prisma.section.findFirst({
        where: { classId: cls.id, OR: [{ sectionName }, { sectionCode: sectionName }] },
      });
      if (!section) {
        section = await prisma.section.create({
          data: { classId: cls.id, sectionName, sectionCode: sectionName.slice(0, 8).toUpperCase() },
        });
      }

      const email =
        mapped.email?.toLowerCase() ||
        `imported.${job.schoolId}.${jobId}.${row.rowIndex}@erplms.local`;
      let userId: number | null = null;
      if (options.createLogins && studentRole) {
        const existing = await prisma.user.findUnique({ where: { emailId: email } });
        if (!existing) {
          const tempPassword = randomBytes(18).toString("base64url");
          const u = await prisma.user.create({
            data: {
              emailId: email,
              password: await hashPassword(tempPassword),
              isVerified: true,
              isActive: true,
              organizationId: school.organizationId,
              schoolId: job.schoolId,
            },
          });
          await prisma.userRole.create({ data: { userId: u.id, roleId: studentRole.id } });
          userId = u.id;
          createdUserIds.push(u.id);
          generatedLogins.push({ email, password: tempPassword, role: "STUDENT" });
        }
      }

      const student = await prisma.student.create({
        data: {
          schoolId: job.schoolId,
          userId,
          firstName: mapped.firstName || "Student",
          lastName: mapped.lastName || "",
          dateOfBirth: mapped.dateOfBirth ? new Date(mapped.dateOfBirth) : new Date("2014-01-01"),
          gender: mapped.gender || "Unspecified",
          email,
          phoneNumber: mapped.phoneNumber || mapped.guardianPhoneNumber || "",
          address: "",
          city: "",
          state: "",
          zipCode: "",
          country: "India",
          fatherName: mapped.fatherName || "",
          motherName: mapped.motherName || "",
          guardianName: mapped.fatherName || mapped.motherName || "",
          guardianPhoneNumber: mapped.guardianPhoneNumber || "",
          guardianEmail: mapped.guardianEmail || "",
          guardianAddress: "",
          guardianCity: "",
          guardianState: "",
          guardianZipCode: "",
          guardianCountry: "India",
          admissionNumber: mapped.admissionNumber || null,
          aadhaarLast4: mapped.aadhaarLast4?.slice(-4) || null,
          importJobId: job.id,
        },
      });

      const roll = mapped.rollNumber || String(row.rowIndex + 1);
      let enrollment;
      try {
        enrollment = await prisma.studentEnrollment.create({
          data: {
            schoolId: job.schoolId,
            studentId: student.id,
            academicYearId: job.academicYearId,
            classId: cls.id,
            sectionId: section.id,
            rollNumber: roll,
            admissionDate: new Date(),
            status: "ACTIVE",
            importJobId: job.id,
          },
        });
      } catch {
        enrollment = await prisma.studentEnrollment.create({
          data: {
            schoolId: job.schoolId,
            studentId: student.id,
            academicYearId: job.academicYearId,
            classId: cls.id,
            sectionId: section.id,
            rollNumber: `${roll}-${job.id}-${row.rowIndex}`,
            admissionDate: new Date(),
            status: "ACTIVE",
            importJobId: job.id,
          },
        });
      }

      if (mapped.guardianEmail && parentRole && options.createLogins) {
        const gEmail = mapped.guardianEmail.toLowerCase();
        let parent = await prisma.parent.findFirst({ where: { schoolId: job.schoolId, email: gEmail } });
        if (!parent) {
          const existingU = await prisma.user.findUnique({ where: { emailId: gEmail } });
          if (!existingU) {
            const tempPassword = randomBytes(18).toString("base64url");
            const pu = await prisma.user.create({
              data: {
                emailId: gEmail,
                password: await hashPassword(tempPassword),
                isVerified: true,
                isActive: true,
                organizationId: school.organizationId,
                schoolId: job.schoolId,
              },
            });
            await prisma.userRole.create({ data: { userId: pu.id, roleId: parentRole.id } });
            createdUserIds.push(pu.id);
            generatedLogins.push({ email: gEmail, password: tempPassword, role: "PARENT" });
            parent = await prisma.parent.create({
              data: {
                userId: pu.id,
                schoolId: job.schoolId,
                firstName: mapped.fatherName?.split(" ")[0] || "Parent",
                lastName: mapped.fatherName?.split(" ").slice(1).join(" ") || "",
                email: gEmail,
                phoneNumber: mapped.guardianPhoneNumber || "",
                address: "",
                city: "",
                state: "",
                zipCode: "",
                country: "India",
              },
            });
          }
        }
        if (parent) {
          await prisma.parentStudent.create({
            data: {
              parentId: parent.id,
              studentId: student.id,
              relationship: "FATHER",
              isPrimary: true,
            },
          }).catch(() => undefined);
        }
      }

      try {
        await feesService.assignFeesForEnrollment(enrollment.id);
      } catch {
        // best-effort
      }

      await prisma.importJobRow.update({
        where: { id: row.id },
        data: { createdEntityType: "Student", createdEntityId: student.id, status: "OK" },
      });
    }

    const prevOptions =
      job.options && typeof job.options === "object" && !Array.isArray(job.options)
        ? (job.options as Record<string, unknown>)
        : {};
    await prisma.importJob.update({
      where: { id: jobId },
      data: {
        status: "COMPLETED",
        committedAt: new Date(),
        options: { ...prevOptions, ...options, createdUserIds },
      },
    });
    await emitDomainEvent({
      eventType: "ImportCommitted",
      schoolId: job.schoolId,
      academicYearId: job.academicYearId,
      actorId: user.id,
      entityType: "ImportJob",
      entityId: job.id,
    });
    await invalidateStudentRoster(job.schoolId, job.academicYearId);
    await cacheInvalidate(cacheKeys.classes(job.schoolId));
    await invalidateSchoolDashboards({
      schoolId: job.schoolId,
      academicYearId: job.academicYearId,
      organizationId: school.organizationId,
      platform: true,
    });
    return { ...(await this.get(user, jobId)), generatedLogins };
  }

  async rollback(user: AuthUser, jobId: number) {
    const job = await prisma.importJob.findUnique({ where: { id: jobId } });
    if (!job) throw new AppError("Import job not found", 404);
    await assertSchoolAccess(user, job.schoolId);
    await prisma.$transaction(async (tx) => {
      const students = await tx.student.findMany({
        where: { importJobId: jobId },
        select: { userId: true },
      });
      const optionUserIds = Array.isArray((job.options as { createdUserIds?: unknown } | null)?.createdUserIds)
        ? ((job.options as { createdUserIds: number[] }).createdUserIds)
        : [];
      const userIds = [
        ...new Set(
          [...students.map((s) => s.userId), ...optionUserIds].filter((id): id is number => typeof id === "number"),
        ),
      ];
      await tx.parentStudent.deleteMany({ where: { student: { importJobId: jobId } } });
      await tx.studentEnrollment.deleteMany({ where: { importJobId: jobId } });
      await tx.student.deleteMany({ where: { importJobId: jobId } });
      if (userIds.length) {
        await tx.parent.deleteMany({ where: { userId: { in: userIds } } });
        await tx.userRole.deleteMany({ where: { userId: { in: userIds } } });
        await tx.session.deleteMany({ where: { userId: { in: userIds } } });
        await tx.otpVerification.deleteMany({ where: { userId: { in: userIds } } });
        await tx.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await tx.importJob.update({
        where: { id: jobId },
        data: { status: "ROLLED_BACK", rolledBackAt: new Date() },
      });
    });
    return this.get(user, jobId);
  }

  async get(user: AuthUser, jobId: number) {
    const job = await prisma.importJob.findUnique({
      where: { id: jobId },
      include: { rows: { orderBy: { rowIndex: "asc" } } },
    });
    if (!job) throw new AppError("Import job not found", 404);
    await assertSchoolAccess(user, job.schoolId);
    return job;
  }

  async list(user: AuthUser, schoolId: number) {
    await assertSchoolAccess(user, schoolId);
    return prisma.importJob.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  }
}

export const importsService = new ImportsService();

export const commitSchema = z.object({
  createMissingClasses: z.boolean().optional().default(true),
  createLogins: z.boolean().optional().default(false),
});
