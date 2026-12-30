import { asyncHandler } from "../../controllers/api.controller.js";
import { ok } from "../../utils/response.js";
import { generateRentCharges } from "./rent-charge-generation.service.js";

export const generateRentChargesController = asyncHandler(
  async (req, res) => {
    const result = await generateRentCharges(
      req.body.billing_period,
      req.user!.organizationId,
      req.user!.id,
      req.ip,
    );
    ok(res, result, "Rent charges generated");
  },
);
