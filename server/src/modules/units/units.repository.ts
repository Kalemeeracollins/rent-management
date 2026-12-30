import { pool } from "../../database/pool.js";
import type { UnitInput, UnitPatch } from "./units.types.js";

export async function listUnits(organizationId: number, search = "") {
  const value = `%${search}%`;
  const [rows] = await pool.execute(
    "SELECT u.*,b.name AS building,f.name AS floor,l.id AS lease_id,l.tenant_id,t.full_name AS tenant FROM units u JOIN buildings b ON b.id=u.building_id AND b.organization_id=? LEFT JOIN floors f ON f.id=u.floor_id LEFT JOIN leases l ON l.unit_id=u.id AND l.status='ACTIVE' AND l.organization_id=? LEFT JOIN tenants t ON t.id=l.tenant_id WHERE u.organization_id=? AND (u.unit_number LIKE ? OR u.name LIKE ?) ORDER BY u.unit_number",
    [organizationId, organizationId, organizationId, value, value],
  );
  return rows;
}
export async function findUnit(id: number, organizationId: number) {
  const [rows] = await pool.execute(
    "SELECT u.*,b.name AS building,f.name AS floor FROM units u JOIN buildings b ON b.id=u.building_id AND b.organization_id=? LEFT JOIN floors f ON f.id=u.floor_id AND f.organization_id=? WHERE u.id=? AND u.organization_id=?",
    [organizationId, organizationId, id, organizationId],
  );
  return (rows as Record<string, unknown>[])[0];
}
export async function buildingBelongsToOrganization(
  buildingId: number,
  organizationId: number,
) {
  const [rows] = await pool.execute(
    "SELECT id FROM buildings WHERE id=? AND organization_id=?",
    [buildingId, organizationId],
  );
  return (rows as unknown[]).length > 0;
}
export async function floorBelongsToBuilding(
  floorId: number,
  buildingId: number,
  organizationId: number,
) {
  const [rows] = await pool.execute(
    "SELECT id FROM floors WHERE id=? AND building_id=? AND organization_id=?",
    [floorId, buildingId, organizationId],
  );
  return (rows as unknown[]).length > 0;
}
export async function insertUnit(input: UnitInput, organizationId: number) {
  const [result] = await pool.execute(
    "INSERT INTO units(organization_id,building_id,floor_id,unit_number,unit_type,name,description,monthly_rent,status) VALUES(?,?,?,?,?,?,?,?,?)",
    [
      organizationId,
      input.building_id,
      input.floor_id ?? null,
      input.unit_number,
      input.unit_type,
      input.name ?? null,
      input.description ?? null,
      input.monthly_rent,
      input.status ?? "VACANT",
    ],
  );
  return (result as { insertId: number }).insertId;
}
export async function updateUnit(id: number, input: UnitPatch, organizationId: number) {
  const fields = Object.keys(input).filter((field) =>
    [
      "building_id",
      "floor_id",
      "unit_number",
      "unit_type",
      "name",
      "description",
      "monthly_rent",
      "status",
    ].includes(field),
  );
  if (!fields.length) return false;
  const values = fields.map((field) => input[field as keyof UnitPatch] ?? null);
  const [result] = await pool.execute(
    `UPDATE units SET ${fields.map((field) => `${field}=?`).join(",")} WHERE id=? AND organization_id=?`,
    [...values, id, organizationId],
  );
  return Boolean((result as { affectedRows: number }).affectedRows);
}
export async function countActiveLeases(id: number, organizationId: number) {
  const [[row]] = (await pool.execute(
    "SELECT COUNT(*) AS count FROM leases WHERE unit_id=? AND organization_id=? AND status IN ('ACTIVE','UPCOMING')",
    [id, organizationId],
  )) as unknown as [[{ count: number }], unknown];
  return Number(row.count);
}
export async function deleteUnit(id: number, organizationId: number) {
  await pool.execute("DELETE FROM units WHERE id=? AND organization_id=?", [id, organizationId]);
}
