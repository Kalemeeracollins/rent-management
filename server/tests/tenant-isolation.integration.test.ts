import assert from "node:assert/strict";
import test, { after } from "node:test";
import { randomUUID } from "node:crypto";
import { pool } from "../src/database/pool.js";
import { createFloor } from "../src/controllers/api.controller.js";
import { listUnits } from "../src/modules/units/units.repository.js";
import { createUnit, updateUnit } from "../src/modules/units/units.service.js";
import type { Request, Response, NextFunction } from "express";

after(async () => {
  await pool.end();
});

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
  let buildingAId: number | undefined;
  let buildingBId: number | undefined;
  let unitAId: number | undefined;
  let floorAId: number | undefined;
  let floorBId: number | undefined;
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
    buildingAId = Number((buildingA as { insertId: number }).insertId);
    buildingBId = Number((buildingB as { insertId: number }).insertId);
    const [floorA] = await connection.execute(
      "INSERT INTO floors(organization_id,building_id,name,floor_number) VALUES(?,?,?,?)",
      [organizationA, buildingAId, `Floor A ${suffix}`, 1],
    );
    floorAId = Number((floorA as { insertId: number }).insertId);
    const [floorB] = await connection.execute(
      "INSERT INTO floors(organization_id,building_id,name,floor_number) VALUES(?,?,?,?)",
      [organizationB, buildingBId, `Floor B ${suffix}`, 1],
    );
    floorBId = Number((floorB as { insertId: number }).insertId);
    const [unitA] = await connection.execute(
      "INSERT INTO units(organization_id,building_id,floor_id,unit_number,unit_type,monthly_rent,status) VALUES(?,?,?,?,?,?,'VACANT')",
      [organizationA, buildingAId, floorAId, `A-${suffix}`, "SHOP", 100000],
    );
    unitAId = Number((unitA as { insertId: number }).insertId);
    await connection.execute(
      "INSERT INTO units(organization_id,building_id,unit_number,unit_type,monthly_rent,status) VALUES(?,?,?,?,?,'VACANT')",
      [organizationB, buildingBId, `B-${suffix}`, "SHOP", 100000],
    );

    const aRows = await listUnits(organizationA, suffix);
    const bRows = await listUnits(organizationB, suffix);
    assert.equal((aRows as Array<{ unit_number: string }>).map((row) => row.unit_number).join(""), `A-${suffix}`);
    assert.equal((bRows as Array<{ unit_number: string }>).map((row) => row.unit_number).join(""), `B-${suffix}`);

    await assert.rejects(
      createUnit(
        {
          building_id: buildingBId,
          unit_number: `CROSS-${suffix}`,
          unit_type: "SHOP",
          monthly_rent: 100000,
        },
        1,
        organizationA,
      ),
      { message: "Building not found" },
    );
    await assert.rejects(
      createUnit(
        {
          building_id: buildingAId,
          floor_id: floorBId,
          unit_number: `CROSS-FLOOR-${suffix}`,
          unit_type: "SHOP",
          monthly_rent: 100000,
        },
        1,
        organizationA,
      ),
      { message: "Floor not found in the selected building" },
    );
    await assert.rejects(
      updateUnit(unitAId, { floor_id: floorBId }, 1, organizationA),
      { message: "Floor not found in the selected building" },
    );

    let floorError: unknown;
    await createFloor(
      {
        body: {
          building_id: buildingBId,
          name: `Cross-org floor ${suffix}`,
          floor_number: 2,
        },
        user: {
          id: 1,
          name: "Test",
          email: "test@example.com",
          role: "OWNER",
          organizationId: organizationA,
        },
      } as Request,
      {} as Response,
      ((error?: unknown) => {
        floorError = error;
      }) as NextFunction,
    );
    assert.ok(floorError instanceof Error);
    assert.equal(floorError.message, "Building not found");
  } finally {
    if (organizationA) {
      await connection.execute("DELETE FROM floors WHERE organization_id=?", [organizationA]);
      await connection.execute("DELETE FROM units WHERE organization_id=?", [organizationA]);
      await connection.execute("DELETE FROM buildings WHERE organization_id=?", [organizationA]);
      await connection.execute("DELETE FROM organizations WHERE id=?", [organizationA]);
    }
    if (organizationB) {
      await connection.execute("DELETE FROM floors WHERE organization_id=?", [organizationB]);
      await connection.execute("DELETE FROM units WHERE organization_id=?", [organizationB]);
      await connection.execute("DELETE FROM buildings WHERE organization_id=?", [organizationB]);
      await connection.execute("DELETE FROM organizations WHERE id=?", [organizationB]);
    }
    connection.release();
  }
});
