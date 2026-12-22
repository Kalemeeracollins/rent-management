import type { RequestHandler } from "express";
import { pool } from "../../database/pool.js";
import { AppError } from "../../errors/AppError.js";
import { ok } from "../../utils/response.js";
import { asyncHandler } from "../../controllers/api.controller.js";

async function currentTenant(userId: number, organizationId: number) {
  const [[tenant]] = (await pool.execute(
    "SELECT id,tenant_number,full_name,business_name,phone,email,address,status FROM tenants WHERE user_id=? AND organization_id=? AND status='ACTIVE'",
    [userId, organizationId],
  )) as unknown as [[Record<string, unknown> | undefined], unknown];
  if (!tenant) throw new AppError(404, "Tenant account is not linked");
  return tenant;
}

export const tenantProfile: RequestHandler = asyncHandler(async (req, res) => {
  ok(res, await currentTenant(req.user!.id, req.user!.organizationId), "Tenant profile retrieved");
});

export const tenantAccount: RequestHandler = asyncHandler(async (req, res) => {
  const tenant = await currentTenant(req.user!.id, req.user!.organizationId);
  const tenantId = Number(tenant.id);
  const [charges] = await pool.execute(
    `SELECT rc.id,rc.billing_period,rc.amount_due,rc.amount_paid,rc.due_date,rc.status,u.unit_number,b.name AS building
     FROM rent_charges rc JOIN units u ON u.id=rc.unit_id JOIN buildings b ON b.id=u.building_id
     WHERE rc.tenant_id=? AND rc.organization_id=? ORDER BY rc.due_date DESC`,
    [tenantId, req.user!.organizationId],
  );
  const [payments] = await pool.execute(
    "SELECT id,receipt_number,amount,payment_date,payment_method,transaction_reference FROM payments WHERE tenant_id=? AND organization_id=? ORDER BY payment_date DESC",
    [tenantId, req.user!.organizationId],
  );
  const [leases] = await pool.execute(
    "SELECT l.id,l.start_date,l.end_date,l.monthly_rent,l.security_deposit,l.status,u.unit_number,b.name AS building FROM leases l JOIN units u ON u.id=l.unit_id JOIN buildings b ON b.id=u.building_id WHERE l.tenant_id=? AND l.organization_id=? ORDER BY l.start_date DESC",
    [tenantId, req.user!.organizationId],
  );
  ok(res, { tenant, charges, payments, leases }, "Tenant account retrieved");
});

export const tenantMaintenance: RequestHandler = asyncHandler(async (req, res) => {
  const tenant = await currentTenant(req.user!.id, req.user!.organizationId);
  const tenantId = Number(tenant.id);
  const [result] = await pool.execute(
    `INSERT INTO maintenance_requests(request_number,organization_id,building_id,unit_id,tenant_id,title,description,priority,status)
     SELECT ?,b.organization_id,b.id,l.unit_id,?,?,?,?,'OPEN'
     FROM leases l JOIN units u ON u.id=l.unit_id JOIN buildings b ON b.id=u.building_id
     WHERE l.tenant_id=? AND l.organization_id=? AND l.status='ACTIVE' LIMIT 1`,
    [`MR-${Date.now()}`, tenantId, req.body.title, req.body.description ?? null, req.body.priority ?? "MEDIUM", tenantId, req.user!.organizationId],
  );
  const id = (result as { insertId: number }).insertId;
  if (!id) throw new AppError(422, "Tenant has no active leased unit");
  ok(res, { id }, "Maintenance request submitted");
});
