import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requireAnyPermission,
  requirePermission,
} from "../../common";
import { schoolsController } from "./schools.controller";

const router = Router();

router.get(
  "/",
  authenticate,
  requireAnyPermission("org.schools.read", "school.academics.read"),
  asyncHandler(schoolsController.list),
);

router.post(
  "/",
  authenticate,
  requirePermission("org.schools.create"),
  asyncHandler(schoolsController.create),
);

router.get(
  "/:id",
  authenticate,
  requireAnyPermission("org.schools.read", "school.academics.read"),
  asyncHandler(schoolsController.get),
);

router.patch(
  "/:id",
  authenticate,
  requirePermission("org.schools.manage"),
  asyncHandler(schoolsController.update),
);

export const schoolsRoutes = router;
