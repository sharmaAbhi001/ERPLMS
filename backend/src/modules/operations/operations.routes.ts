import type { Request, Response } from "express";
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
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";
import { libraryRoutes } from "../library/library.routes";
import { hrRoutes, payrollRoutes } from "../hr/hr.routes";

function schoolIdOf(req: Request) {
  return Number(req.query.schoolId ?? req.body?.schoolId);
}

class OpsController {
  vehicles = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.transportVehicle.findMany({ where: { schoolId }, orderBy: { registrationNo: "asc" } });
    return sendSuccess(res, data, "Vehicles");
  };
  createVehicle = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        registrationNo: z.string().min(1),
        vehicleType: z.string().default("BUS"),
        capacity: z.number().int().positive(),
        driverName: z.string().optional(),
        driverPhone: z.string().optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const data = await prisma.transportVehicle.create({ data: body });
    return sendSuccess(res, data, "Vehicle created", 201);
  };
  routes = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.transportRoute.findMany({
      where: { schoolId },
      include: { allocations: true },
    });
    return sendSuccess(res, data, "Routes");
  };
  createRoute = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        routeName: z.string().min(1),
        routeCode: z.string().min(1),
        stops: z.array(z.string()).optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const data = await prisma.transportRoute.create({
      data: { ...body, routeCode: body.routeCode.toUpperCase(), stops: body.stops ?? [] },
    });
    return sendSuccess(res, data, "Route created", 201);
  };
  allocateTransport = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        vehicleId: z.number().int().positive(),
        routeId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
        pickupStop: z.string().optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const [vehicle, route, enrollment] = await Promise.all([
      prisma.transportVehicle.findFirst({ where: { id: body.vehicleId, schoolId: body.schoolId } }),
      prisma.transportRoute.findFirst({ where: { id: body.routeId, schoolId: body.schoolId } }),
      prisma.studentEnrollment.findFirst({ where: { id: body.studentEnrollmentId, schoolId: body.schoolId } }),
    ]);
    if (!vehicle || !route || !enrollment) throw new AppError("Vehicle, route, or enrollment not found", 404);
    const data = await prisma.transportAllocation.upsert({
      where: { studentEnrollmentId: body.studentEnrollmentId },
      create: {
        vehicleId: body.vehicleId,
        routeId: body.routeId,
        studentEnrollmentId: body.studentEnrollmentId,
        pickupStop: body.pickupStop,
      },
      update: { vehicleId: body.vehicleId, routeId: body.routeId, pickupStop: body.pickupStop },
    });
    return sendSuccess(res, data, "Allocated");
  };

  buildings = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const data = await prisma.hostelBuilding.findMany({
      where: { schoolId },
      include: { rooms: { include: { allocations: true } } },
    });
    return sendSuccess(res, data, "Hostel");
  };
  createBuilding = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        name: z.string().min(1),
        gender: z.string().default("MIXED"),
        rooms: z.array(z.object({ roomNumber: z.string(), capacity: z.number().int().positive().default(2) })).optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const data = await prisma.hostelBuilding.create({
      data: {
        schoolId: body.schoolId,
        name: body.name,
        gender: body.gender,
        rooms: { create: body.rooms ?? [] },
      },
      include: { rooms: true },
    });
    return sendSuccess(res, data, "Building created", 201);
  };
  allocateHostel = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        roomId: z.number().int().positive(),
        studentEnrollmentId: z.number().int().positive(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const room = await prisma.hostelRoom.findUnique({
      where: { id: body.roomId },
      include: { building: true, allocations: { where: { endDate: null } } },
    });
    if (!room || room.building.schoolId !== body.schoolId) throw new AppError("Room not found", 404);
    const enrollment = await prisma.studentEnrollment.findFirst({
      where: { id: body.studentEnrollmentId, schoolId: body.schoolId },
    });
    if (!enrollment) throw new AppError("Enrollment not found", 404);
    const occupied = room.allocations.filter((a) => a.studentEnrollmentId !== body.studentEnrollmentId).length;
    if (occupied >= room.capacity) throw new AppError("Room is at capacity", 409);
    const data = await prisma.hostelAllocation.upsert({
      where: { studentEnrollmentId: body.studentEnrollmentId },
      create: { roomId: body.roomId, studentEnrollmentId: body.studentEnrollmentId },
      update: { roomId: body.roomId },
    });
    return sendSuccess(res, data, "Allocated");
  };
}

const c = new OpsController();
const router = Router();

const t = [authenticate, requireModule("TRANSPORT")] as const;
router.get("/transport/vehicles", ...t, requirePermission("school.transport.read"), asyncHandler(c.vehicles));
router.post("/transport/vehicles", ...t, requirePermission("school.transport.manage"), asyncHandler(c.createVehicle));
router.get("/transport/routes", ...t, requirePermission("school.transport.read"), asyncHandler(c.routes));
router.post("/transport/routes", ...t, requirePermission("school.transport.manage"), asyncHandler(c.createRoute));
router.post("/transport/allocate", ...t, requirePermission("school.transport.manage"), asyncHandler(c.allocateTransport));

const h = [authenticate, requireModule("HOSTEL")] as const;
router.get("/hostel/buildings", ...h, requirePermission("school.hostel.read"), asyncHandler(c.buildings));
router.post("/hostel/buildings", ...h, requirePermission("school.hostel.manage"), asyncHandler(c.createBuilding));
router.post("/hostel/allocate", ...h, requirePermission("school.hostel.manage"), asyncHandler(c.allocateHostel));

// Library, HR and payroll live in their own modules; served under /ops as before.
router.use("/library", libraryRoutes);
router.use("/hr", hrRoutes);
router.use("/payroll", payrollRoutes);

export const operationsRoutes = router;
