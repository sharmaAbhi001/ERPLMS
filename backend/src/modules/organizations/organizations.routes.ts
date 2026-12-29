import { Router } from "express";
import {
  asyncHandler,
  authenticate,
  requireAnyPermission,
  requirePermission,
  requireSuperAdmin,
} from "../../common";
import { organizationsController } from "./organizations.controller";

const router = Router();

router.get(
  "/public/:slug",
  asyncHandler(organizationsController.publicBySlug),
);

router.get(
  "/",
  authenticate,
  requireSuperAdmin,
  asyncHandler(organizationsController.list),
);

router.post(
  "/owners",
  authenticate,
  requireSuperAdmin,
  asyncHandler(organizationsController.createOwner),
);

router.patch(
  "/:id/status",
  authenticate,
  requireSuperAdmin,
  asyncHandler(organizationsController.setStatus),
);

router.get(
  "/me",
  authenticate,
  requirePermission("org.schools.read"),
  asyncHandler(organizationsController.mine),
);

router.get(
  "/users/stats",
  authenticate,
  requireAnyPermission("org.staff.read", "school.staff.read", "org.staff.manage"),
  asyncHandler(organizationsController.userStats),
);

router.get(
  "/users",
  authenticate,
  requireAnyPermission("org.staff.read", "school.staff.read", "org.staff.manage"),
  asyncHandler(organizationsController.listUsers),
);

router.post(
  "/users/:userId/deactivate",
  authenticate,
  requireAnyPermission("org.staff.manage", "school.staff.manage"),
  asyncHandler(organizationsController.deactivateUser),
);

router.post(
  "/users/:userId/reactivate",
  authenticate,
  requireAnyPermission("org.staff.manage", "school.staff.manage"),
  asyncHandler(organizationsController.reactivateUser),
);

router.get(
  "/members",
  authenticate,
  requirePermission("org.staff.read"),
  asyncHandler(organizationsController.listMembers),
);

router.post(
  "/members",
  authenticate,
  requirePermission("org.staff.manage"),
  asyncHandler(organizationsController.createStaff),
);

router.patch(
  "/members/:userId/role",
  authenticate,
  requirePermission("org.staff.manage"),
  asyncHandler(organizationsController.assignRole),
);

export const organizationsRoutes = router;
