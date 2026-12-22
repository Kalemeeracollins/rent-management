import { Router } from "express";
import { authorize } from "../../middleware/auth.js";
import { pool } from "../../database/pool.js";
import { ok } from "../../utils/response.js";
import { asyncHandler } from "../../controllers/api.controller.js";
import { AppError } from "../../errors/AppError.js";

export const organizationsRouter = Router();

organizationsRouter.get(
  "/",
  authorize("SUPER_ADMIN"),
  asyncHandler(async (_req, res) => {
    const [rows] = await pool.query(
      "SELECT id,name,slug,status,data_region,created_at FROM organizations ORDER BY name",
    );
    ok(res, rows, "Organizations retrieved");
  }),
);

organizationsRouter.get(
  "/current",
  asyncHandler(async (req, res) => {
    if (!req.user?.organizationId) throw new AppError(401, "Organization context is missing");
    const [[organization]] = (await pool.execute(
      "SELECT id,name,slug,status,data_region FROM organizations WHERE id=?",
      [req.user?.organizationId],
    )) as unknown as [[Record<string, unknown> | undefined], unknown];
    if (!organization) throw new AppError(404, "Organization not found");
    ok(res, organization, "Organization retrieved");
  }),
);
