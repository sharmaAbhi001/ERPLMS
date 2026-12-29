import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireModule,
} from "../../common";
import { academicsController } from "./academics.controller";

const router = Router();

router.get(
  "/sessions",
  authenticate,
  requirePermission("school.academics.read"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.listSessions),
);

router.post(
  "/sessions",
  authenticate,
  requirePermission("school.academics.manage"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.createSession),
);

router.get(
  "/sessions/:id",
  authenticate,
  requirePermission("school.academics.read"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.getSession),
);

router.patch(
  "/sessions/:id/status",
  authenticate,
  requirePermission("school.academics.manage"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.updateSessionStatus),
);

router.get(
  "/terms",
  authenticate,
  requirePermission("school.academics.read"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.listTerms),
);

router.post(
  "/terms",
  authenticate,
  requirePermission("school.academics.manage"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.createTerm),
);

router.get(
  "/classes",
  authenticate,
  requirePermission("school.classes.read"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.listClasses),
);

router.post(
  "/classes",
  authenticate,
  requirePermission("school.classes.manage"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.createClass),
);

router.post(
  "/sections",
  authenticate,
  requirePermission("school.classes.manage"),
  requireModule("ACADEMICS"),
  asyncHandler(academicsController.createSection),
);

export const academicsRoutes = router;
