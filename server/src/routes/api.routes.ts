import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { usersRouter } from "../modules/users/users.routes.js";
import { buildingsRouter } from "../modules/buildings/buildings.routes.js";
import { tenantsRouter } from "../modules/tenants/tenants.routes.js";
import { floorsRouter } from "../modules/floors/floors.routes.js";
import { unitsRouter } from "../modules/units/units.routes.js";
import { leasesRouter } from "../modules/leases/leases.routes.js";
import { paymentsRouter } from "../modules/payments/payments.routes.js";
import { maintenanceRouter } from "../modules/maintenance/maintenance.routes.js";
import {
  arrears,
  auditLogs,
  dashboard,
  listMaintenance,
  listTenants,
  report,
} from "../controllers/api.controller.js";
import { validate } from "../middleware/validate.js";
import { listFilterSchema, paginationSchema } from "../validators/schemas.js";
import { organizationsRouter } from "../modules/organizations/organizations.routes.js";
import { advancedRouter } from "../modules/advanced/advanced.routes.js";
import { paymentWebhooksRouter } from "../modules/payments/payment-webhooks.routes.js";

export const apiRouter = Router();
apiRouter.use("/auth", authRouter);
apiRouter.use("/webhooks/payments", paymentWebhooksRouter);
apiRouter.use(authenticate);
apiRouter.use("/advanced", advancedRouter);
apiRouter.use("/organizations", organizationsRouter);
apiRouter.use("/users", usersRouter);
const portfolioRoles = authorize("SUPER_ADMIN", "OWNER", "MANAGER");
apiRouter.get("/dashboard", portfolioRoles, dashboard);
apiRouter.get("/dashboard/summary", portfolioRoles, dashboard);
apiRouter.get("/dashboard/rent", portfolioRoles, dashboard);
apiRouter.get("/dashboard/occupancy", portfolioRoles, dashboard);
apiRouter.get("/dashboard/recent-payments", portfolioRoles, dashboard);
apiRouter.get("/dashboard/arrears", portfolioRoles, dashboard);
apiRouter.use("/tenants", tenantsRouter);
apiRouter.use("/buildings", buildingsRouter);
apiRouter.use("/floors", floorsRouter);
apiRouter.use("/units", unitsRouter);
apiRouter.use("/leases", leasesRouter);
apiRouter.use("/payments", paymentsRouter);
apiRouter.get("/arrears", portfolioRoles, arrears);
apiRouter.get("/arrears/:tenantId", portfolioRoles, arrears);
apiRouter.use("/maintenance", maintenanceRouter);
apiRouter.get("/audit-logs", authorize("SUPER_ADMIN", "OWNER", "MANAGER"), auditLogs);
apiRouter.get("/reports/rent", portfolioRoles, report);
apiRouter.get("/reports/payments", portfolioRoles, report);
apiRouter.get("/reports/occupancy", portfolioRoles, report);
apiRouter.get("/reports/arrears", portfolioRoles, arrears);
apiRouter.get("/reports/tenants", portfolioRoles, validate(paginationSchema), listTenants);
apiRouter.get(
  "/reports/maintenance",
  portfolioRoles,
  validate(listFilterSchema),
  listMaintenance,
);
