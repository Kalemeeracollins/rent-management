import { Router } from "express";
import { authorize } from "../../middleware/auth.js";
import { pool } from "../../database/pool.js";
import { ok } from "../../utils/response.js";
import { asyncHandler } from "../../controllers/api.controller.js";
import { AppError } from "../../errors/AppError.js";

export const advancedRouter = Router();

advancedRouter.get(
  "/meters",
  asyncHandler(async (req, res) => {
    if (!req.user?.organizationId) throw new AppError(401, "Organization context is missing");
    const [rows] = await pool.execute(
      "SELECT * FROM utility_meters WHERE organization_id=? ORDER BY meter_name",
      [req.user?.organizationId],
    );
    ok(res, rows, "Meters retrieved");
  }),
);

advancedRouter.post(
  "/meters",
  authorize("OWNER", "MANAGER", "ADMIN"),
  asyncHandler(async (req, res) => {
    const organizationId = req.user?.organizationId;
    if (!organizationId) throw new AppError(401, "Organization context is missing");
    const [result] = await pool.execute(
      "INSERT INTO utility_meters(organization_id,building_id,unit_id,meter_name,meter_type,multiplier) VALUES(?,?,?,?,?,?)",
      [organizationId, req.body.buildingId, req.body.unitId ?? null, req.body.meterName, req.body.meterType, req.body.multiplier ?? 1],
    );
    ok(res, { id: (result as { insertId: number }).insertId }, "Meter created");
  }),
);

advancedRouter.post(
  "/visitors",
  authorize("SECURITY", "STAFF", "MANAGER", "ADMIN", "OWNER"),
  asyncHandler(async (req, res) => {
    const organizationId = req.user?.organizationId;
    if (!organizationId) throw new AppError(401, "Organization context is missing");
    const [result] = await pool.execute(
      "INSERT INTO security_visitors(organization_id,building_id,visitor_name,phone,purpose,host_name,check_in_at,created_by) VALUES(?,?,?,?,?,?,NOW(),?)",
      [organizationId, req.body.buildingId, req.body.visitorName, req.body.phone ?? null, req.body.purpose ?? null, req.body.hostName ?? null, req.user?.id],
    );
    ok(res, { id: (result as { insertId: number }).insertId }, "Visitor logged");
  }),
);

advancedRouter.post(
  "/bookings",
  authorize("OWNER", "MANAGER", "ADMIN"),
  asyncHandler(async (req, res) => {
    const organizationId = req.user?.organizationId;
    if (!organizationId) throw new AppError(401, "Organization context is missing");
    const [result] = await pool.execute(
      "INSERT INTO revenue_bookings(organization_id,building_id,booking_type,customer_name,phone,start_at,end_at,amount,created_by) VALUES(?,?,?,?,?,?,?,?,?)",
      [organizationId, req.body.buildingId, req.body.bookingType, req.body.customerName, req.body.phone ?? null, req.body.startAt, req.body.endAt, req.body.amount, req.user?.id],
    );
    ok(res, { id: (result as { insertId: number }).insertId }, "Booking created");
  }),
);
