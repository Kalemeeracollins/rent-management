import { Router } from "express";
import { authorize } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  archiveTenant,
  createTenant,
  getTenant,
  listTenants,
  listAvailableTenantUsers,
  updateTenant,
} from "../../controllers/api.controller.js";
import {
  idSchema,
  paginationSchema,
  tenantPatchSchema,
  tenantListSchema,
  tenantPortalUsersSchema,
  tenantSchema,
} from "../../validators/schemas.js";
import { tenantAccount, tenantMaintenance, tenantProfile } from "./tenant-portal.js";

export const tenantsRouter = Router();
tenantsRouter.get("/me", authorize("TENANT"), tenantProfile);
tenantsRouter.get("/me/account", authorize("TENANT"), tenantAccount);
tenantsRouter.post("/me/maintenance", authorize("TENANT"), tenantMaintenance);
const operations = authorize("SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "STAFF");
const management = authorize("SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN");
tenantsRouter.get("/", validate(tenantListSchema), listTenants);
tenantsRouter.get(
  "/portal-users",
  management,
  validate(tenantPortalUsersSchema),
  listAvailableTenantUsers,
);
tenantsRouter.post("/", operations, validate(tenantSchema), createTenant);
tenantsRouter.get("/:id", validate(idSchema), getTenant);
tenantsRouter.patch(
  "/:id",
  operations,
  validate(tenantPatchSchema),
  updateTenant,
);
tenantsRouter.delete("/:id", management, validate(idSchema), archiveTenant);
