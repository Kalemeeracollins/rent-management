import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { pool } from "../src/database/pool.js";
import { listUnits } from "../src/modules/units/units.repository.js";

test("organization-scoped unit repository never returns another organization's unit", async (t) => {
  let connection;
  try {
    connection = await pool.getConnection();
  } catch {
    t.skip("MySQL is not available; database integration tests require a running test database");
    return;
  }

  const suffix = randomUUID().slice(0, 8);
  let organizationA: number | undefined;
  let organizationB: number | undefined;
  try {
    const [orgs] = await connection.execute(
      "INSERT INTO organizations(name,slug,data_region) VALUES(?,?,?)",
      [`Isolation A ${suffix}`, `isolation-a-${suffix}`, "UGANDA"],
    );
    organizationA = Number((orgs as { insertId: number }).insertId);
    const [orgsB] = await connection.execute(
      "INSERT INTO organizations(name,slug,data_region) VALUES(?,?,?)",
      [`Isolation B ${suffix}`, `isolation-b-${suffix}`, "UGANDA"],
    );
    organizationB = Number((orgsB as { insertId: number }).insertId);

    const [buildingA] = await connection.execute(
      "INSERT INTO buildings(organization_id,name,location,status) VALUES(?,?,?,'ACTIVE')",
      [organizationA, `Isolation Building A ${suffix}`, "Masaka"],
    );
    const [buildingB] = await connection.execute(
      "INSERT INTO buildings(organization_id,name,location,status) VALUES(?,?,?,'ACTIVE')",
      [organizationB, `Isolation Building B ${suffix}`, "Masaka"],
    );
    await connection.execute(
      "INSERT INTO units(organization_id,building_id,unit_number,unit_type,monthly_rent,status) VALUES(?,?,?,?,?,'VACANT')",
      [organizationA, (buildingA as { insertId: number }).insertId, `A-${suffix}`, "SHOP", 100000],
    );
    await connection.execute(
      "INSERT INTO units(organization_id,building_id,unit_number,unit_type,monthly_rent,status) VALUES(?,?,?,?,?,'VACANT')",
      [organizationB, (buildingB as { insertId: number }).insertId, `B-${suffix}`, "SHOP", 100000],
    );

    const aRows = await listUnits(organizationA, suffix);
    const bRows = await listUnits(organizationB, suffix);
    assert.equal((aRows as Array<{ unit_number: string }>).map((row) => row.unit_number).join(""), `A-${suffix}`);
    assert.equal((bRows as Array<{ unit_number: string }>).map((row) => row.unit_number).join(""), `B-${suffix}`);
  } finally {
    if (organizationA) {
      await connection.execute("DELETE FROM units WHERE organization_id=?", [organizationA]);
      await connection.execute("DELETE FROM buildings WHERE organization_id=?", [organizationA]);
      await connection.execute("DELETE FROM organizations WHERE id=?", [organizationA]);
    }
    if (organizationB) {
      await connection.execute("DELETE FROM units WHERE organization_id=?", [organizationB]);
      await connection.execute("DELETE FROM buildings WHERE organization_id=?", [organizationB]);
      await connection.execute("DELETE FROM organizations WHERE id=?", [organizationB]);
    }
    connection.release();
  }
});
