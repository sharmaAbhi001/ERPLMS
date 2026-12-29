import { Router } from "express";
import { asyncHandler, authenticate, requireModule, requirePermission, sendSuccess } from "../../common";
import { parseId } from "../../common/schoolAccess";
import { prepareYearMove, previewYearMove, startNewYear, undoYearMove } from "./year-move.service";

const router = Router();
// Two separate checks: the move changes students and the school year.
const guard = [authenticate, requirePermission("school.students.manage"), requirePermission("school.academics.manage"), requireModule("STUDENTS")];

router.get("/", ...guard, asyncHandler(async (req, res) => sendSuccess(res, await previewYearMove(req.user!, parseId(String(req.query.schoolId ?? ""))), "Next year")));
router.post("/prepare", ...guard, asyncHandler(async (req, res) => sendSuccess(res, await prepareYearMove(req.user!, req.body), "Next year prepared", 201)));
router.post("/undo", ...guard, asyncHandler(async (req, res) => sendSuccess(res, await undoYearMove(req.user!, req.body), "Move undone")));
router.post("/start", ...guard, asyncHandler(async (req, res) => sendSuccess(res, await startNewYear(req.user!, req.body), "New year started")));

export const yearMoveRoutes = router;
