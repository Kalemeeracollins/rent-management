import type { NextFunction, Request, Response } from "express";
import { hash as hashArgon2id, Algorithm } from "@node-rs/argon2";
import { pool } from "../database/pool.js";
import { AppError } from "../errors/AppError.js";
import { ok } from "../utils/response.js";
import { pageMeta, pagination } from "../utils/pagination.js";
import { audit } from "../services/audit.service.js";
import { getReceipt, recordPayment } from "../services/finance.service.js";
import {
  createLease as createLeaseTransaction,
  terminateLease as terminateLeaseTransaction,
} from "../modules/leases/lease.service.js";

export type AsyncHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<unknown>;
export const asyncHandler =
  (handler: AsyncHandler): AsyncHandler =>
  async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
const resourceId = (req: Request) => {
  const value = Number(req.params.id);
  if (!Number.isInteger(value) || value < 1)
    throw new AppError(400, "Invalid resource id");
  return value;
};
const insertId = (result: unknown) => (result as { insertId: number }).insertId;

export const meController = asyncHandler(async (req, res) => ok(res, req.user));
export const logoutController = asyncHandler(async (req, res) => {
  await audit(
    req.user?.id,
    "LOGOUT",
    "AUTH",
    req.user?.id,
    "User logged out",
    req.ip,
  );
  ok(res, null, "Logged out successfully");
});
export const listUsers = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    "SELECT u.id,u.name,u.email,u.phone,m.role,u.status,u.last_login,u.created_at FROM users u INNER JOIN organization_memberships m ON m.user_id=u.id AND m.organization_id=? AND m.status='ACTIVE' ORDER BY u.name",
    [req.user!.organizationId],
  );
  ok(res, rows, "Users retrieved");
});
export const createUser = asyncHandler(async (req, res) => {
  const hash = await hashArgon2id(req.body.password, {
    algorithm: Algorithm.Argon2id,
  });
  const [result] = await pool.execute(
    "INSERT INTO users(name,email,phone,password_hash,role,status,organization_id) VALUES(?,?,?,?,?,'ACTIVE',?)",
    [
      req.body.name,
      req.body.email.toLowerCase(),
      req.body.phone ?? null,
      hash,
      req.body.role,
      req.user!.organizationId,
    ],
  );
  const id = insertId(result);
  await pool.execute(
    "INSERT INTO organization_memberships(organization_id,user_id,role,status) VALUES(?,?,?,'ACTIVE')",
    [req.user!.organizationId, id, req.body.role],
  );
  await audit(
    req.user?.id,
    "CREATE_USER",
    "USER",
    id,
    `User ${req.body.email} created`,
    req.ip,
  );
  ok(res, { id }, "User created successfully");
});
export const updateUser = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  if (id === req.user?.id && req.body.status && req.body.status !== "ACTIVE")
    throw new AppError(409, "You cannot deactivate your own account");
  const fields: string[] = [];
  const values: Array<string | number | null> = [];
  for (const field of ["name", "phone", "role", "status"] as const)
    if (req.body[field] !== undefined) {
      fields.push(`${field}=?`);
      values.push(req.body[field] as string | number | null);
    }
  if (req.body.password) {
    fields.push("password_hash=?");
    values.push(
      await hashArgon2id(req.body.password, {
        algorithm: Algorithm.Argon2id,
      }),
    );
  }
  if (!fields.length) throw new AppError(400, "No fields to update");
  await pool.execute(`UPDATE users u INNER JOIN organization_memberships m ON m.user_id=u.id AND m.organization_id=? AND m.status='ACTIVE' SET ${fields.map((field) => `u.${field}`).join(",")} WHERE u.id=?`, [
    req.user!.organizationId,
    ...values,
    id,
  ]);
  await audit(
    req.user?.id,
    "USER_PERMISSION_CHANGE",
    "USER",
    id,
    "User account updated",
    req.ip,
  );
  ok(res, { id }, "User updated successfully");
});

export const listTenants = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(
    req.query as { page?: string; limit?: string },
  );
  const search = `%${String(req.query.search ?? "")}%`;
  const organizationId = req.user!.organizationId;
  const filters = ["t.organization_id=?"];
  const filterValues: Array<string | number> = [organizationId];
  if (req.query.status) {
    filters.push("t.status=?");
    filterValues.push(String(req.query.status));
  }
  if (req.query.occupancy === "OCCUPIED") filters.push("EXISTS (SELECT 1 FROM leases lo WHERE lo.tenant_id=t.id AND lo.organization_id=t.organization_id AND lo.status='ACTIVE')");
  if (req.query.occupancy === "NOT_OCCUPIED") filters.push("NOT EXISTS (SELECT 1 FROM leases lo WHERE lo.tenant_id=t.id AND lo.organization_id=t.organization_id AND lo.status='ACTIVE')");
  if (req.query.building_id) {
    filters.push(`EXISTS (
      SELECT 1 FROM leases lb
      JOIN units ub ON ub.id=lb.unit_id AND ub.organization_id=lb.organization_id
      WHERE lb.tenant_id=t.id AND lb.organization_id=t.organization_id
        AND lb.status='ACTIVE' AND ub.building_id=?
    )`);
    filterValues.push(Number(req.query.building_id));
  }
  filters.push("(t.full_name LIKE ? OR t.business_name LIKE ? OR t.phone LIKE ? OR t.email LIKE ? OR t.tenant_number LIKE ?)");
  filterValues.push(search, search, search, search, search);
  const where = filters.join(" AND ");
  const [[count]] = (await pool.execute(
    `SELECT COUNT(*) AS total FROM tenants t WHERE ${where}`,
    filterValues,
  )) as unknown as [[{ total: number }], unknown];
  const [rows] = await pool.execute(
    `SELECT t.id,t.tenant_number,t.full_name,t.business_name,t.phone,t.email,t.address,t.emergency_contact,t.notes,t.user_id,t.status,
      CASE WHEN l.id IS NULL THEN 'NOT_OCCUPIED' ELSE 'OCCUPIED' END AS occupancy,
      l.id AS lease_id,u.id AS unit_id,u.unit_number,b.name AS building,COALESCE(l.monthly_rent,0) AS monthly_rent,
      COALESCE((SELECT SUM(amount) FROM payments p WHERE p.tenant_id=t.id AND p.organization_id=?),0) AS amount_paid,
      (SELECT email FROM users tu WHERE tu.id=t.user_id) AS user_email
      FROM tenants t
      LEFT JOIN leases l ON l.id=(SELECT l2.id FROM leases l2 WHERE l2.tenant_id=t.id AND l2.organization_id=t.organization_id AND l2.status='ACTIVE' ORDER BY l2.start_date DESC,l2.id DESC LIMIT 1)
      LEFT JOIN units u ON u.id=l.unit_id AND u.organization_id=t.organization_id
      LEFT JOIN buildings b ON b.id=u.building_id AND b.organization_id=t.organization_id
      WHERE ${where} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
    [organizationId, ...filterValues, limit, offset],
  );
  ok(
    res,
    rows,
    "Tenants retrieved",
    pageMeta(page, limit, Number(count.total)),
  );
});
export const getTenant = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[tenant]] = (await pool.execute("SELECT * FROM tenants WHERE id=? AND organization_id=?", [
    id, req.user!.organizationId,
  ])) as unknown as [[Record<string, unknown>], unknown];
  if (!tenant) throw new AppError(404, "Tenant not found");
  const [leases] = await pool.execute(
    "SELECT l.*,u.unit_number,b.name AS building FROM leases l JOIN units u ON u.id=l.unit_id JOIN buildings b ON b.id=u.building_id WHERE l.tenant_id=? AND l.organization_id=? ORDER BY l.start_date DESC",
    [id, req.user!.organizationId],
  );
  const [payments] = await pool.execute(
    "SELECT id,receipt_number,amount,payment_date,payment_method,period_from,period_to FROM payments WHERE tenant_id=? AND organization_id=? ORDER BY payment_date DESC",
    [id, req.user!.organizationId],
  );
  const [maintenance] = await pool.execute(
    "SELECT id,request_number,title,status,priority,created_at FROM maintenance_requests WHERE tenant_id=? AND organization_id=? ORDER BY created_at DESC",
    [id, req.user!.organizationId],
  );
  ok(res, { ...tenant, leases, payments, maintenance });
});
export const createTenant = asyncHandler(async (req, res) => {
  const number = `TEN-${Date.now()}`;
  if (req.body.user_id !== undefined && req.body.user_id !== null) {
    const [[user]] = (await pool.execute(
      `SELECT u.id FROM users u
       WHERE u.id=? AND u.organization_id=? AND u.role='TENANT' AND u.status='ACTIVE'
         AND NOT EXISTS (SELECT 1 FROM tenants t WHERE t.user_id=u.id AND t.organization_id=u.organization_id)`,
      [req.body.user_id, req.user!.organizationId],
    )) as unknown as [[{ id: number } | undefined], unknown];
    if (!user) throw new AppError(422, "The selected user must be an active tenant user in this organization");
  }
  const [result] = await pool.execute(
    "INSERT INTO tenants (tenant_number,organization_id,user_id,full_name,business_name,phone,email,address,national_id_optional,emergency_contact,notes,status) VALUES (?,?,?, ?,?,?,?,?,?,?,?,'ACTIVE')",
    [
      number,
      req.user!.organizationId,
      req.body.user_id ?? null,
      req.body.full_name,
      req.body.business_name ?? null,
      req.body.phone,
      req.body.email ?? null,
      req.body.address ?? null,
      req.body.national_id_optional ?? null,
      req.body.emergency_contact ?? null,
      req.body.notes ?? null,
    ],
  );
  const id = insertId(result);
  await audit(
    req.user?.id,
    "CREATE_TENANT",
    "TENANT",
    id,
    `Tenant ${number} created`,
    req.ip,
  );
  ok(res, { id, tenant_number: number }, "Tenant created successfully");
});
export const updateTenant = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const fields = [
    "full_name",
    "business_name",
    "phone",
    "email",
    "address",
    "national_id_optional",
    "emergency_contact",
    "notes",
    "status",
    "user_id",
  ] as const;
  const supplied = fields.filter((field) => req.body[field] !== undefined);
  if (!supplied.length) throw new AppError(400, "No fields to update");
  const values = supplied.map(
    (field) => req.body[field] as string | number | null,
  );
  if (req.body.user_id !== undefined && req.body.user_id !== null) {
    const [[user]] = (await pool.execute(
      `SELECT u.id FROM users u
       WHERE u.id=? AND u.organization_id=? AND u.role='TENANT' AND u.status='ACTIVE'
         AND NOT EXISTS (SELECT 1 FROM tenants t WHERE t.user_id=u.id
           AND t.organization_id=u.organization_id AND t.id<>?)`,
      [req.body.user_id, req.user!.organizationId, id],
    )) as unknown as [[{ id: number } | undefined], unknown];
    if (!user) throw new AppError(422, "The selected user must be an active tenant user in this organization");
  }
  await pool.execute(
    `UPDATE tenants SET ${supplied.map((field) => `${field}=?`).join(",")} WHERE id=? AND organization_id=?`,
    [...values, id, req.user!.organizationId],
  );
  await audit(
    req.user?.id,
    "UPDATE_TENANT",
    "TENANT",
    id,
    "Tenant updated",
    req.ip,
  );
  ok(res, { id }, "Tenant updated successfully");
});

export const listAvailableTenantUsers = asyncHandler(async (req, res) => {
  const tenantId = req.query.tenant_id ? Number(req.query.tenant_id) : null;
  const [rows] = await pool.execute(
    `SELECT u.id,u.name,u.email,u.status
     FROM users u
     WHERE u.organization_id=? AND u.role='TENANT'
       AND (u.status='ACTIVE' OR u.id=(SELECT user_id FROM tenants
         WHERE id=? AND organization_id=?))
       AND NOT EXISTS (
         SELECT 1 FROM tenants t
         WHERE t.user_id=u.id AND t.organization_id=u.organization_id
           AND (? IS NULL OR t.id<>?)
       )
     ORDER BY u.name`,
    [req.user!.organizationId, tenantId, req.user!.organizationId, tenantId, tenantId],
  );
  ok(res, rows, "Available tenant portal users retrieved");
});

export const archiveTenant = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  await pool.execute("UPDATE tenants SET status='ARCHIVED' WHERE id=? AND organization_id=?", [id, req.user!.organizationId]);
  await audit(
    req.user?.id,
    "ARCHIVE_TENANT",
    "TENANT",
    id,
    "Tenant archived",
    req.ip,
  );
  ok(res, { id }, "Tenant archived successfully");
});

export const listBuildings = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(
    req.query as { page?: string; limit?: string },
  );
  const search = `%${String(req.query.search ?? "")}%`;
  const [[count]] = (await pool.execute(
    "SELECT COUNT(*) AS total FROM buildings WHERE organization_id=? AND (name LIKE ? OR location LIKE ?)",
    [req.user!.organizationId, search, search],
  )) as unknown as [[{ total: number }], unknown];
  const [rows] = await pool.execute(
    "SELECT b.id,b.name,b.location,b.description,b.status,COUNT(u.id) AS total_units,COALESCE(SUM(u.status='OCCUPIED'),0) AS occupied_units,COALESCE(SUM(u.monthly_rent),0) AS expected_monthly_rent FROM buildings b LEFT JOIN units u ON u.building_id=b.id WHERE b.organization_id=? AND b.name LIKE ? OR b.organization_id=? AND b.location LIKE ? GROUP BY b.id ORDER BY b.name LIMIT ? OFFSET ?",
    [req.user!.organizationId, search, req.user!.organizationId, search, limit, offset],
  );
  ok(
    res,
    rows,
    "Buildings retrieved",
    pageMeta(page, limit, Number(count.total)),
  );
});
export const getBuilding = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[building]] = (await pool.execute(
    "SELECT * FROM buildings WHERE id=? AND organization_id=?",
    [id, req.user!.organizationId],
  )) as unknown as [[Record<string, unknown>], unknown];
  if (!building) throw new AppError(404, "Building not found");
  const [floors] = await pool.execute(
    "SELECT * FROM floors WHERE building_id=? AND organization_id=? ORDER BY floor_number",
    [id, req.user!.organizationId],
  );
  const [units] = await pool.execute(
    "SELECT * FROM units WHERE building_id=? AND organization_id=? ORDER BY unit_number",
    [id, req.user!.organizationId],
  );
  ok(res, { ...building, floors, units });
});
export const createBuilding = asyncHandler(async (req, res) => {
  const [result] = await pool.execute(
    "INSERT INTO buildings(organization_id,name,location,description,status) VALUES (?,?,?,?,'ACTIVE')",
    [req.user!.organizationId, req.body.name, req.body.location, req.body.description ?? null],
  );
  const id = insertId(result);
  await audit(
    req.user?.id,
    "CREATE_BUILDING",
    "BUILDING",
    id,
    `Building ${req.body.name} created`,
    req.ip,
  );
  ok(res, { id }, "Building created successfully");
});
export const updateBuilding = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  await pool.execute(
    "UPDATE buildings SET name=COALESCE(?,name),location=COALESCE(?,location),description=COALESCE(?,description) WHERE id=? AND organization_id=?",
    [
      req.body.name ?? null,
      req.body.location ?? null,
      req.body.description ?? null,
      id,
      req.user!.organizationId,
    ],
  );
  await audit(
    req.user?.id,
    "UPDATE_BUILDING",
    "BUILDING",
    id,
    "Building updated",
    req.ip,
  );
  ok(res, { id }, "Building updated successfully");
});
export const archiveBuilding = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[units]] = (await pool.execute(
    "SELECT COUNT(*) AS count FROM units WHERE building_id=? AND organization_id=? AND status='OCCUPIED'",
    [id, req.user!.organizationId],
  )) as unknown as [[{ count: number }], unknown];
  if (Number(units.count))
    throw new AppError(409, "Occupied buildings cannot be archived");
  await pool.execute("UPDATE buildings SET status='ARCHIVED' WHERE id=? AND organization_id=?", [id, req.user!.organizationId]);
  ok(res, { id }, "Building archived successfully");
});

export const listFloors = asyncHandler(async (req, res) => {
  const buildingId = req.query.building_id
    ? Number(req.query.building_id)
    : null;
  const [rows] = await pool.query(
    "SELECT f.*,b.name AS building,COUNT(u.id) AS unit_count FROM floors f JOIN buildings b ON b.id=f.building_id AND b.organization_id=? LEFT JOIN units u ON u.floor_id=f.id AND u.organization_id=? WHERE f.organization_id=? AND (? IS NULL OR f.building_id=?) GROUP BY f.id ORDER BY b.name,f.floor_number",
    [req.user!.organizationId, req.user!.organizationId, req.user!.organizationId, buildingId, buildingId],
  );
  ok(res, rows, "Floors retrieved");
});
export const getFloor = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[floor]] = (await pool.execute(
    "SELECT f.*,b.name AS building FROM floors f JOIN buildings b ON b.id=f.building_id WHERE f.id=? AND f.organization_id=?",
    [id, req.user!.organizationId],
  )) as unknown as [[Record<string, unknown>], unknown];
  if (!floor) throw new AppError(404, "Floor not found");
  const [units] = await pool.execute(
    "SELECT * FROM units WHERE floor_id=? AND organization_id=? ORDER BY unit_number",
    [id, req.user!.organizationId],
  );
  ok(res, { ...floor, units });
});
export const createFloor = asyncHandler(async (req, res) => {
  const [[building]] = (await pool.execute(
    "SELECT id FROM buildings WHERE id=? AND organization_id=?",
    [req.body.building_id, req.user!.organizationId],
  )) as unknown as [[{ id: number } | undefined], unknown];
  if (!building) throw new AppError(404, "Building not found");
  const [result] = await pool.execute(
    "INSERT INTO floors(organization_id,building_id,name,floor_number,description) VALUES(?,?,?,?,?)",
    [
      req.user!.organizationId,
      req.body.building_id,
      req.body.name,
      req.body.floor_number,
      req.body.description ?? null,
    ],
  );
  const id = insertId(result);
  await audit(
    req.user?.id,
    "CREATE_FLOOR",
    "FLOOR",
    id,
    "Floor created",
    req.ip,
  );
  ok(res, { id }, "Floor created successfully");
});
export const updateFloor = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  await pool.execute(
    "UPDATE floors SET name=COALESCE(?,name),floor_number=COALESCE(?,floor_number),description=COALESCE(?,description) WHERE id=? AND organization_id=?",
    [
      req.body.name ?? null,
      req.body.floor_number ?? null,
      req.body.description ?? null,
      id,
      req.user!.organizationId,
    ],
  );
  await audit(
    req.user?.id,
    "UPDATE_FLOOR",
    "FLOOR",
    id,
    "Floor updated",
    req.ip,
  );
  ok(res, { id }, "Floor updated successfully");
});
export const deleteFloor = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[units]] = (await pool.execute(
    "SELECT COUNT(*) AS count FROM units WHERE floor_id=? AND organization_id=?",
    [id, req.user!.organizationId],
  )) as unknown as [[{ count: number }], unknown];
  if (Number(units.count))
    throw new AppError(409, "Floor with units cannot be deleted");
  await pool.execute("DELETE FROM floors WHERE id=? AND organization_id=?", [id, req.user!.organizationId]);
  ok(res, { id }, "Floor deleted successfully");
});

export const listUnits = asyncHandler(async (req, res) => {
  const search = `%${String(req.query.search ?? "")}%`;
  const [rows] = await pool.execute(
    "SELECT u.*,b.name AS building,f.name AS floor,l.id AS lease_id,l.tenant_id,t.full_name AS tenant,COALESCE((SELECT SUM(rc.amount_due-rc.amount_paid) FROM rent_charges rc WHERE rc.tenant_id=l.tenant_id AND rc.status<>'PAID'),0) AS balance FROM units u JOIN buildings b ON b.id=u.building_id LEFT JOIN floors f ON f.id=u.floor_id LEFT JOIN leases l ON l.unit_id=u.id AND l.status='ACTIVE' LEFT JOIN tenants t ON t.id=l.tenant_id WHERE u.unit_number LIKE ? OR u.name LIKE ? ORDER BY u.unit_number LIMIT 100",
    [search, search],
  );
  ok(res, rows);
});
export const getUnit = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[unit]] = (await pool.execute(
    "SELECT u.*,b.name AS building,f.name AS floor FROM units u JOIN buildings b ON b.id=u.building_id LEFT JOIN floors f ON f.id=u.floor_id WHERE u.id=?",
    [id],
  )) as unknown as [[Record<string, unknown>], unknown];
  if (!unit) throw new AppError(404, "Unit not found");
  const [leases] = await pool.execute(
    "SELECT l.*,t.full_name AS tenant FROM leases l JOIN tenants t ON t.id=l.tenant_id WHERE l.unit_id=? ORDER BY l.start_date DESC",
    [id],
  );
  ok(res, { ...unit, leases });
});
export const createUnit = asyncHandler(async (req, res) => {
  const [result] = await pool.execute(
    "INSERT INTO units(building_id,floor_id,unit_number,unit_type,name,description,monthly_rent,status) VALUES(?,?,?,?,?,?,?,?)",
    [
      req.body.building_id,
      req.body.floor_id ?? null,
      req.body.unit_number,
      req.body.unit_type,
      req.body.name ?? null,
      req.body.description ?? null,
      req.body.monthly_rent,
      req.body.status ?? "VACANT",
    ],
  );
  const id = insertId(result);
  await audit(req.user?.id, "CREATE_UNIT", "UNIT", id, "Unit created", req.ip);
  ok(res, { id }, "Unit created successfully");
});
export const updateUnit = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const fields = [
    "floor_id",
    "unit_number",
    "unit_type",
    "name",
    "description",
    "monthly_rent",
    "status",
  ] as const;
  const supplied = fields.filter((field) => req.body[field] !== undefined);
  if (!supplied.length) throw new AppError(400, "No fields to update");
  const values = supplied.map(
    (field) => req.body[field] as string | number | null,
  );
  await pool.execute(
    `UPDATE units SET ${supplied.map((field) => `${field}=?`).join(",")} WHERE id=?`,
    [...values, id],
  );
  await audit(req.user?.id, "UPDATE_UNIT", "UNIT", id, "Unit updated", req.ip);
  ok(res, { id }, "Unit updated successfully");
});
export const deleteUnit = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[lease]] = (await pool.execute(
    "SELECT COUNT(*) AS count FROM leases WHERE unit_id=? AND status IN ('ACTIVE','UPCOMING')",
    [id],
  )) as unknown as [[{ count: number }], unknown];
  if (Number(lease.count))
    throw new AppError(409, "Unit with an active lease cannot be deleted");
  await pool.execute("DELETE FROM units WHERE id=?", [id]);
  ok(res, { id }, "Unit deleted successfully");
});
export const listLeases = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    "SELECT l.*,t.full_name AS tenant,u.unit_number,b.name AS building FROM leases l JOIN tenants t ON t.id=l.tenant_id JOIN units u ON u.id=l.unit_id JOIN buildings b ON b.id=u.building_id WHERE l.organization_id=? ORDER BY l.end_date",
    [req.user!.organizationId],
  );
  ok(res, rows);
});
export const getLease = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[lease]] = (await pool.execute(
    "SELECT l.*,t.full_name AS tenant,u.unit_number,b.name AS building FROM leases l JOIN tenants t ON t.id=l.tenant_id JOIN units u ON u.id=l.unit_id JOIN buildings b ON b.id=u.building_id WHERE l.id=? AND l.organization_id=?",
    [id, req.user!.organizationId],
  )) as unknown as [[Record<string, unknown>], unknown];
  if (!lease) throw new AppError(404, "Lease not found");
  ok(res, lease);
});
export const createLease = asyncHandler(async (req, res) => {
  const result = await createLeaseTransaction(req.body, req.user!.id, req.user!.organizationId, req.ip);
  ok(res, result, "Lease created successfully");
});
export const updateLease = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const fields = [
    "start_date",
    "end_date",
    "monthly_rent",
    "security_deposit",
    "payment_due_day",
    "status",
    "notes",
  ] as const;
  const supplied = fields.filter((field) => req.body[field] !== undefined);
  if (!supplied.length) throw new AppError(400, "No fields to update");
  const values = supplied.map(
    (field) => req.body[field] as string | number | null,
  );
  await pool.execute(
    `UPDATE leases SET ${supplied.map((field) => `${field}=?`).join(",")} WHERE id=? AND organization_id=?`,
    [...values, id, req.user!.organizationId],
  );
  if (req.body.status === "TERMINATED" || req.body.status === "EXPIRED")
    await pool.execute(
      "UPDATE units u JOIN leases l ON l.unit_id=u.id AND l.organization_id=? SET u.status='VACANT' WHERE l.id=? AND NOT EXISTS (SELECT 1 FROM leases other WHERE other.unit_id=u.id AND other.id<>l.id AND other.organization_id=? AND other.status='ACTIVE')",
      [req.user!.organizationId, id, req.user!.organizationId],
    );
  await audit(
    req.user?.id,
    "UPDATE_LEASE",
    "LEASE",
    id,
    "Lease updated",
    req.ip,
  );
  ok(res, { id }, "Lease updated successfully");
});
export const deleteLease = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  await pool.execute("UPDATE leases SET status='TERMINATED' WHERE id=? AND organization_id=?", [id, req.user!.organizationId]);
  ok(res, { id }, "Lease terminated successfully");
});
export const renewLease = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const endDate = String(req.body.end_date);
  if (!endDate) throw new AppError(400, "New end date is required");
  const [[current]] = (await pool.execute(
    "SELECT tenant_id,unit_id,monthly_rent FROM leases WHERE id=? AND organization_id=?",
    [id, req.user!.organizationId],
  )) as unknown as [
    [{ tenant_id: number; unit_id: number; monthly_rent: number }],
    unknown,
  ];
  if (!current) throw new AppError(404, "Lease not found");
  const [result] = await pool.execute(
    "INSERT INTO leases(organization_id,tenant_id,unit_id,start_date,end_date,monthly_rent,security_deposit,payment_due_day,status,notes) SELECT organization_id,tenant_id,unit_id,end_date,?,?,security_deposit,payment_due_day,'ACTIVE',notes FROM leases WHERE id=? AND organization_id=?",
    [endDate, req.body.monthly_rent ?? current.monthly_rent, id, req.user!.organizationId],
  );
  await pool.execute("UPDATE leases SET status='TERMINATED' WHERE id=? AND organization_id=?", [id, req.user!.organizationId]);
  ok(res, { id: insertId(result) }, "Lease renewed successfully");
});
export const terminateLease = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const result = await terminateLeaseTransaction(id, req.user!.id, req.user!.organizationId, req.ip);
  ok(res, result, "Lease terminated successfully");
});
export const listPayments = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(
    req.query as { page?: string; limit?: string },
  );
  const filters: string[] = ["p.organization_id=?"];
  const values: Array<string | number | null> = [req.user!.organizationId];
  if (req.query.tenant_id) {
    filters.push("p.tenant_id=?");
    values.push(Number(req.query.tenant_id));
  }
  if (req.query.building_id) {
    filters.push("b.id=?");
    values.push(Number(req.query.building_id));
  }
  if (req.query.payment_method) {
    filters.push("p.payment_method=?");
    values.push(String(req.query.payment_method));
  }
  if (req.query.from) {
    filters.push("p.payment_date>=?");
    values.push(String(req.query.from));
  }
  if (req.query.to) {
    filters.push("p.payment_date<=?");
    values.push(String(req.query.to));
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const [rows] = await pool.execute(
    `SELECT p.id,p.receipt_number,p.payment_date,p.amount,p.payment_method,p.transaction_reference,t.full_name AS tenant,u.unit_number,b.name AS building,usr.name AS recorded_by FROM payments p JOIN tenants t ON t.id=p.tenant_id JOIN units u ON u.id=p.unit_id JOIN buildings b ON b.id=u.building_id JOIN users usr ON usr.id=p.recorded_by ${where} ORDER BY p.payment_date DESC LIMIT ? OFFSET ?`,
    [...values, limit, offset],
  );
  const [[count]] = (await pool.execute(
    `SELECT COUNT(*) AS total FROM payments p JOIN buildings b ON b.id=(SELECT building_id FROM units WHERE id=p.unit_id) ${where}`,
    values,
  )) as unknown as [[{ total: number }], unknown];
  ok(
    res,
    rows,
    "Payments retrieved",
    pageMeta(page, limit, Number(count.total)),
  );
});
export const getPayment = asyncHandler(async (req, res) =>
  ok(res, await getReceipt(resourceId(req), req.user!.organizationId), "Payment retrieved"),
);
export const createPayment = asyncHandler(async (req, res) => {
  const data = await recordPayment(
    {
      organizationId: req.user!.organizationId,
      tenantId: req.body.tenant_id,
      unitId: req.body.unit_id,
      leaseId: req.body.lease_id,
      amount: req.body.amount,
      paymentDate: req.body.payment_date,
      paymentMethod: req.body.payment_method,
      transactionReference: req.body.transaction_reference,
      periodFrom: req.body.period_from,
      periodTo: req.body.period_to,
      notes: req.body.notes,
    },
    req.user!.id,
    req.ip,
  );
  ok(res, data, "Payment recorded successfully");
});
export const paymentReceipt = asyncHandler(async (req, res) =>
  ok(res, await getReceipt(resourceId(req), req.user!.organizationId), "Receipt retrieved"),
);
export const listMaintenance = asyncHandler(async (req, res) => {
  const filters: string[] = ["m.organization_id=?"];
  const values: Array<string | number | null> = [req.user!.organizationId];
  if (req.query.building_id) {
    filters.push("m.building_id=?");
    values.push(Number(req.query.building_id));
  }
  if (req.query.status) {
    filters.push("m.status=?");
    values.push(String(req.query.status));
  }
  if (req.query.priority) {
    filters.push("m.priority=?");
    values.push(String(req.query.priority));
  }
  if (req.query.unit_id) {
    filters.push("m.unit_id=?");
    values.push(Number(req.query.unit_id));
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const [rows] = await pool.execute(
    `SELECT m.*,b.name AS building,u.unit_number,t.full_name AS tenant,usr.name AS assigned_name FROM maintenance_requests m JOIN buildings b ON b.id=m.building_id LEFT JOIN units u ON u.id=m.unit_id LEFT JOIN tenants t ON t.id=m.tenant_id LEFT JOIN users usr ON usr.id=m.assigned_to ${where} ORDER BY m.created_at DESC`,
    values,
  );
  ok(res, rows);
});
export const getMaintenance = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  const [[item]] = (await pool.execute(
    "SELECT m.*,b.name AS building,u.unit_number,t.full_name AS tenant,usr.name AS assigned_name FROM maintenance_requests m JOIN buildings b ON b.id=m.building_id LEFT JOIN units u ON u.id=m.unit_id LEFT JOIN tenants t ON t.id=m.tenant_id LEFT JOIN users usr ON usr.id=m.assigned_to WHERE m.id=? AND m.organization_id=?",
    [id, req.user!.organizationId],
  )) as unknown as [[Record<string, unknown>], unknown];
  if (!item) throw new AppError(404, "Maintenance request not found");
  ok(res, item);
});
export const createMaintenance = asyncHandler(async (req, res) => {
  const number = `MR-${Date.now()}`;
  const [result] = await pool.execute(
    "INSERT INTO maintenance_requests(request_number,organization_id,building_id,unit_id,tenant_id,title,description,priority,status,assigned_to,estimated_cost) VALUES (?,?,?,?,?,?,?,?,'OPEN',?,?)",
    [
      number,
      req.user!.organizationId,
      req.body.building_id,
      req.body.unit_id ?? null,
      req.body.tenant_id ?? null,
      req.body.title,
      req.body.description ?? null,
      req.body.priority ?? "MEDIUM",
      req.body.assigned_to ?? null,
      req.body.estimated_cost ?? 0,
    ],
  );
  const id = insertId(result);
  await audit(
    req.user?.id,
    "CREATE_MAINTENANCE",
    "MAINTENANCE",
    id,
    `Maintenance ${number} created`,
    req.ip,
  );
  ok(
    res,
    { id, request_number: number },
    "Maintenance request created successfully",
  );
});
export const updateMaintenance = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  await pool.execute(
    "UPDATE maintenance_requests SET status=COALESCE(?,status),priority=COALESCE(?,priority),assigned_to=COALESCE(?,assigned_to),actual_cost=COALESCE(?,actual_cost),resolved_at=IF(?='COMPLETED',NOW(),resolved_at) WHERE id=? AND organization_id=?",
    [
      req.body.status ?? null,
      req.body.priority ?? null,
      req.body.assigned_to ?? null,
      req.body.actual_cost ?? null,
      req.body.status ?? null,
      id,
      req.user!.organizationId,
    ],
  );
  await audit(
    req.user?.id,
    "UPDATE_MAINTENANCE",
    "MAINTENANCE",
    id,
    "Maintenance request updated",
    req.ip,
  );
  ok(res, { id }, "Maintenance request updated successfully");
});
export const deleteMaintenance = asyncHandler(async (req, res) => {
  const id = resourceId(req);
  await pool.execute(
    "UPDATE maintenance_requests SET status='CANCELLED' WHERE id=? AND organization_id=?",
    [id, req.user!.organizationId],
  );
  await audit(
    req.user?.id,
    "DELETE_MAINTENANCE",
    "MAINTENANCE",
    id,
    "Maintenance request cancelled",
    req.ip,
  );
  ok(res, { id }, "Maintenance request cancelled successfully");
});
export const dashboard = asyncHandler(async (req, res) => {
  const organizationId = req.user!.organizationId;
  const [propertyRows] = await pool.query(
    "SELECT COUNT(DISTINCT building_id) AS total_buildings,COUNT(*) AS total_units,SUM(status='OCCUPIED') AS occupied_units,SUM(status='VACANT') AS vacant_units,COALESCE(SUM(monthly_rent),0) AS expected_monthly_rent FROM units WHERE organization_id=?", [organizationId],
  );
  const [floorRows] = await pool.query(
    "SELECT COUNT(*) AS total_floors FROM floors WHERE organization_id=?", [organizationId],
  );
  const [rentRows] = await pool.query(
    "SELECT COALESCE(SUM(amount),0) AS collected_this_month FROM payments WHERE organization_id=? AND YEAR(payment_date)=YEAR(CURDATE()) AND MONTH(payment_date)=MONTH(CURDATE())", [organizationId],
  );
  const [tenantRows] = await pool.query(
    "SELECT COUNT(*) AS total_tenants,SUM(status='ACTIVE') AS active_tenants FROM tenants WHERE organization_id=?", [organizationId],
  );
  const [maintenanceRows] = await pool.query(
    "SELECT SUM(status IN ('OPEN','IN_PROGRESS','ON_HOLD')) AS open_requests,SUM(priority='URGENT' AND status<>'COMPLETED') AS urgent_requests,SUM(status='COMPLETED') AS completed_requests,COALESCE(SUM(actual_cost),0) AS maintenance_cost FROM maintenance_requests WHERE organization_id=?", [organizationId],
  );
  const [recentPaymentRows] = await pool.query(
    "SELECT p.id,p.receipt_number,p.amount,p.payment_date,p.payment_method,t.full_name AS tenant,u.unit_number,b.name AS building FROM payments p JOIN tenants t ON t.id=p.tenant_id LEFT JOIN units u ON u.id=p.unit_id LEFT JOIN buildings b ON b.id=u.building_id WHERE p.organization_id=? ORDER BY p.payment_date DESC LIMIT 5", [organizationId],
  );
  const [overdueRows] = await pool.query(
    "SELECT t.full_name AS tenant,u.unit_number,b.name AS building,SUM(rc.amount_due - rc.amount_paid) AS balance,MAX(DATEDIFF(CURDATE(), rc.due_date)) AS days_overdue FROM rent_charges rc JOIN tenants t ON t.id=rc.tenant_id JOIN units u ON u.id=rc.unit_id JOIN buildings b ON b.id=u.building_id WHERE rc.organization_id=? AND rc.amount_due > rc.amount_paid GROUP BY t.id,u.id,b.id ORDER BY balance DESC LIMIT 5", [organizationId],
  );
  const [leaseRows] = await pool.query(
    "SELECT t.full_name AS tenant,u.unit_number,b.name AS building,l.end_date,DATEDIFF(l.end_date, CURDATE()) AS days_left FROM leases l JOIN tenants t ON t.id=l.tenant_id JOIN units u ON u.id=l.unit_id JOIN buildings b ON b.id=u.building_id WHERE l.organization_id=? AND l.status='ACTIVE' AND l.end_date >= CURDATE() ORDER BY l.end_date ASC LIMIT 5", [organizationId],
  );
  const [activityRows] = await pool.query(
    "SELECT a.action,a.entity_type,a.description,a.created_at,u.name AS user_name FROM audit_logs a INNER JOIN users u ON u.id=a.user_id AND u.organization_id=? ORDER BY a.created_at DESC LIMIT 6", [organizationId],
  );
  const property = (propertyRows as Array<Record<string, unknown>>)[0];
  const floors = (floorRows as Array<Record<string, unknown>>)[0];
  const rent = (rentRows as Array<Record<string, unknown>>)[0];
  const tenant = (tenantRows as Array<Record<string, unknown>>)[0];
  const maintenance = (maintenanceRows as Array<Record<string, unknown>>)[0];

  const expectedMonthlyRent = Number(property.expected_monthly_rent ?? 0);
  const collectedThisMonth = Number(rent.collected_this_month ?? 0);

  ok(res, {
    property: {
      ...property,
      ...floors,
      occupancy_percentage: Number(property.total_units)
        ? Math.round(
            (Number(property.occupied_units) / Number(property.total_units)) *
              100,
          )
        : 0,
    },
    rent: {
      ...rent,
      outstanding: Math.max(expectedMonthlyRent - collectedThisMonth, 0),
      collection_percentage: expectedMonthlyRent
        ? Math.round((collectedThisMonth / expectedMonthlyRent) * 100)
        : 0,
    },
    tenants: tenant,
    maintenance,
    recent_payments: recentPaymentRows,
    overdue_tenants: overdueRows,
    expiring_leases: leaseRows,
    recent_activity: activityRows,
  });
});
export const arrears = asyncHandler(async (req, res) => {
  const filters: string[] = ["rc.organization_id=?", "rc.amount_due>rc.amount_paid"];
  const values: Array<string | number | null> = [req.user!.organizationId];
  if (req.query.building_id) {
    filters.push("b.id=?");
    values.push(Number(req.query.building_id));
  }
  if (req.query.tenant_id || req.params.tenantId) {
    filters.push("t.id=?");
    values.push(Number(req.query.tenant_id ?? req.params.tenantId));
  }
  const minimumDays = req.query.days_overdue
    ? Number(req.query.days_overdue)
    : null;
  const minimumAmount = req.query.amount ? Number(req.query.amount) : null;
  const [rows] = await pool.execute(
    `SELECT t.id AS tenant_id,t.full_name,t.business_name,b.name AS building,u.unit_number,SUM(rc.amount_due) AS amount_due,SUM(rc.amount_paid) AS amount_paid,SUM(rc.amount_due-rc.amount_paid) AS balance,MIN(rc.due_date) AS due_date,GREATEST(DATEDIFF(CURDATE(),MIN(rc.due_date)),0) AS days_overdue,CASE WHEN MIN(rc.due_date)<CURDATE() THEN 'OVERDUE' ELSE 'UNPAID' END AS status FROM rent_charges rc JOIN tenants t ON t.id=rc.tenant_id JOIN units u ON u.id=rc.unit_id JOIN buildings b ON b.id=u.building_id WHERE ${filters.join(" AND ")} GROUP BY t.id,b.name,u.unit_number HAVING (? IS NULL OR days_overdue>=?) AND (? IS NULL OR balance>=?)`,
    [...values, minimumDays, minimumDays, minimumAmount, minimumAmount],
  );
  ok(res, rows);
});
export const auditLogs = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    "SELECT a.*,u.name AS user_name FROM audit_logs a INNER JOIN users u ON u.id=a.user_id AND u.organization_id=? ORDER BY a.created_at DESC LIMIT 200", [req.user!.organizationId],
  );
  ok(res, rows);
});
export const report = asyncHandler(async (req, res) => {
  const sql = req.path.endsWith("occupancy")
    ? "SELECT b.name,COUNT(u.id) AS total_units,SUM(u.status='OCCUPIED') AS occupied_units,SUM(u.status='VACANT') AS vacant_units FROM buildings b LEFT JOIN units u ON u.building_id=b.id WHERE b.organization_id=? GROUP BY b.id"
    : req.path.endsWith("rent")
      ? "SELECT DATE_FORMAT(payment_date,'%Y-%m') AS period,SUM(amount) AS collected FROM payments WHERE organization_id=? GROUP BY period ORDER BY period"
      : "SELECT payment_date,receipt_number,amount,payment_method FROM payments WHERE organization_id=? ORDER BY payment_date DESC LIMIT 500";
  const [rows] = await pool.query(sql, [req.user!.organizationId]);
  ok(res, rows, "Report retrieved");
});
