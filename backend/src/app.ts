import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { config } from "./config";
import { errorHandler, notFoundHandler, sessionRateLimit } from "./common";
import { apiRouter } from "./routes";

export const createApp = () => {
  const app = express();
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
      exposedHeaders: ["Retry-After"],
    }),
  );
  app.use(
    express.json({
      limit: "8mb",
      // Razorpay signs the exact bytes it sent, so those routes keep them.
      verify: (req, _res, buf) => {
        if (req.url?.startsWith("/api/payments/")) (req as express.Request).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  // No static mount for UPLOAD_DIR. It holds raw import files full of student PII,
  // and a public `/uploads` mount served the parent of the guarded
  // `/uploads/imports` path -- leaving access control to route-match ordering.
  // Import files are downloaded through GET /api/imports/:id/file, which checks the
  // job's school and the caller's permissions.
  app.use(morgan(config.isDev ? "dev" : "combined"));

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "ERPLMS API",
      data: { docs: "/api/health" },
    });
  });

  app.use("/api", sessionRateLimit(), apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
