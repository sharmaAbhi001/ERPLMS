import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "./AppError";
import { config } from "../config";

export const notFoundHandler = (_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
    data: null,
  });
};

function formatZodDetails(err: ZodError) {
  const fields: Record<string, string> = {};
  const issues: { path: string; message: string }[] = [];

  for (const issue of err.issues) {
    const path = issue.path.length > 0 ? issue.path.join(".") : "_root";
    if (!(path in fields)) {
      fields[path] = issue.message;
    }
    issues.push({ path, message: issue.message });
  }

  return { fields, issues };
}

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      data: null,
      details: err.details,
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      data: null,
      details: formatZodDetails(err),
    });
  }

  // Database unique / foreign-key violations are the caller's mistake, not a server fault.
  const prismaCode = (err as { code?: unknown })?.code;
  if (prismaCode === "P2002") {
    return res.status(409).json({
      success: false,
      message: "This record already exists",
      data: null,
    });
  }
  if (prismaCode === "P2003") {
    return res.status(400).json({
      success: false,
      message: "A linked record does not exist",
      data: null,
    });
  }

  // The code is newer than the database: a migration has not been applied here yet.
  if (prismaCode === "P2021" || prismaCode === "P2022") {
    console.error(err);
    return res.status(503).json({
      success: false,
      message: "This is not ready yet. The database needs its latest update first.",
      data: null,
    });
  }

  console.error(err);

  return res.status(500).json({
    success: false,
    message: "Internal server error",
    data: null,
    ...(config.isDev && err instanceof Error ? { details: err.message } : {}),
  });
};
