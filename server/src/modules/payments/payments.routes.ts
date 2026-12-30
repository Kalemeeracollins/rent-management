import { Router } from "express";
import { authorize } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  createPayment,
  getPayment,
  listPayments,
  paymentReceipt,
} from "../../controllers/api.controller.js";
import { generateRentChargesController } from "./rent-charge-generation.controller.js";
import {
  idSchema,
  listFilterSchema,
  paymentSchema,
  rentChargeGenerationSchema,
} from "../../validators/schemas.js";

export const paymentsRouter = Router();
paymentsRouter.post(
  "/rent-charges/generate",
  authorize("OWNER", "MANAGER", "ADMIN", "ACCOUNTANT"),
  validate(rentChargeGenerationSchema),
  generateRentChargesController,
);
paymentsRouter.get("/", validate(listFilterSchema), listPayments);
paymentsRouter.get("/:id", validate(idSchema), getPayment);
paymentsRouter.post(
  "/",
  authorize("SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "ACCOUNTANT"),
  validate(paymentSchema),
  createPayment,
);
paymentsRouter.get("/:id/receipt", validate(idSchema), paymentReceipt);
