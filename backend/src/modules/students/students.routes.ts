import { Router } from "express";
import { asyncHandler, authenticate, requireAnyPermission, requirePermission, requireModule } from "../../common";
import { studentsController } from "./students.controller";

const router = Router();

router.get(
  "/",
  authenticate,
  requireAnyPermission("school.students.read", "school.students.read.assigned"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.list),
);
router.post(
  "/",
  authenticate,
  requirePermission("school.students.manage"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.create),
);
router.post(
  "/admit",
  authenticate,
  requirePermission("school.students.manage"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.admit),
);
router.post(
  "/enrollments/promote",
  authenticate,
  requirePermission("school.students.manage"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.promote),
);
router.post(
  "/enrollments/bulk-promote",
  authenticate,
  requirePermission("school.students.manage"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.bulkPromote),
);
router.post(
  "/enrollments",
  authenticate,
  requirePermission("school.students.manage"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.enroll),
);
router.patch(
  "/enrollments/:id",
  authenticate,
  requirePermission("school.students.manage"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.patchEnrollment),
);
router.get(
  "/:id/360",
  authenticate,
  requireAnyPermission("school.students.read", "school.students.read.assigned"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.get360),
);
router.get(
  "/:id",
  authenticate,
  requireAnyPermission("school.students.read", "school.students.read.assigned"),
  requireModule("STUDENTS"),
  asyncHandler(studentsController.get),
);

export const studentsRoutes = router;
