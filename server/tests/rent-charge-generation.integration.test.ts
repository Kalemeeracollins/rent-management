import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { pool } from "../src/database/pool.js";
import { generateRentCharges } from "../src/modules/payments/rent-charge-generation.service.js";
import { rentChargeGenerationSchema } from "../src/validators/schemas.js";

after(async () => {
  await pool.end();
});

test("rent-charge generation accepts a valid billing period only", () => {
  assert.equal(
    rentChargeGenerationSchema.safeParse({
      body: { billing_period: "2030-06" },
    }).success,
    true,
  );
  assert.equal(
    rentChargeGenerationSchema.safeParse({
      body: { billing_period: "2030-13" },
    }).success,
    false,
  );
});

test("monthly rent generation is organization-scoped, full-month-only, and idempotent", async (t) => {
  let connection;
  try {
    connection = await pool.getConnection();
  } catch {
    t.skip("MySQL is not available; database integration tests require a running test database");
    return;
  }
  connection.release();

  const suffix = randomUUID().slice(0, 8);
  let organizationId: number | undefined;
  let userId: number | undefined;
  let otherOrganizationId: number | undefined;
  let otherUserId: number | undefined;
  let buildingId: number | undefined;
  let tenantId: number | undefined;
  let fullMonthLeaseId: number | undefined;
  let partialMonthLeaseId: number | undefined;

  try {
    const [organization] = await pool.execute(
      "INSERT INTO organizations(name,slug,data_region) VALUES(?,?,?)",
      [`Billing ${suffix}`, `billing-${suffix}`, "UGANDA"],
    );
    organizationId = Number((organization as { insertId: number }).insertId);
    const [otherOrganization] = await pool.execute(
      "INSERT INTO organizations(name,slug,data_region) VALUES(?,?,?)",
      [`Other Billing ${suffix}`, `other-billing-${suffix}`, "UGANDA"],
    );
    otherOrganizationId = Number(
      (otherOrganization as { insertId: number }).insertId,
    );
    const [user] = await pool.execute(
      "INSERT INTO users(organization_id,name,email,password_hash,role,status) VALUES(?,?,?,?,?,'ACTIVE')",
      [
        organizationId,
        "Billing Test",
        `billing-${suffix}@example.test`,
        "test-hash",
        "OWNER",
      ],
    );
    userId = Number((user as { insertId: number }).insertId);
    const [otherUser] = await pool.execute(
      "INSERT INTO users(organization_id,name,email,password_hash,role,status) VALUES(?,?,?,?,?,'ACTIVE')",
      [
        otherOrganizationId,
        "Other Billing Test",
        `other-billing-${suffix}@example.test`,
        "test-hash",
        "OWNER",
      ],
    );
    otherUserId = Number((otherUser as { insertId: number }).insertId);
    const [building] = await pool.execute(
      "INSERT INTO buildings(organization_id,name,location,status) VALUES(?,?,?,'ACTIVE')",
      [organizationId, `Billing Building ${suffix}`, "Test location"],
    );
    buildingId = Number((building as { insertId: number }).insertId);
    const [tenant] = await pool.execute(
      "INSERT INTO tenants(organization_id,tenant_number,full_name,phone,status) VALUES(?,?,?,?,'ACTIVE')",
      [organizationId, `TEN-${suffix}`, "Billing Tenant", "0700000000"],
    );
    tenantId = Number((tenant as { insertId: number }).insertId);
    const [unit] = await pool.execute(
      "INSERT INTO units(organization_id,building_id,unit_number,unit_type,monthly_rent,status) VALUES(?,?,?,'SHOP',1000,'OCCUPIED')",
      [organizationId, buildingId, `UNIT-${suffix}`],
    );
    const unitId = Number((unit as { insertId: number }).insertId);
    const [fullMonthLease] = await pool.execute(
      "INSERT INTO leases(organization_id,tenant_id,unit_id,start_date,end_date,monthly_rent,payment_due_day,status) VALUES(?,?,?,'2030-06-01','2030-06-30',1000,5,'ACTIVE')",
      [organizationId, tenantId, unitId],
    );
    fullMonthLeaseId = Number((fullMonthLease as { insertId: number }).insertId);
    const [partialMonthLease] = await pool.execute(
      "INSERT INTO leases(organization_id,tenant_id,unit_id,start_date,end_date,monthly_rent,payment_due_day,status) VALUES(?,?,?,'2030-06-15','2030-06-30',500,5,'ACTIVE')",
      [organizationId, tenantId, unitId],
    );
    partialMonthLeaseId = Number((partialMonthLease as { insertId: number }).insertId);

    const firstRun = await generateRentCharges("2030-06", organizationId, userId);
    const repeatedRun = await generateRentCharges("2030-06", organizationId, userId);
    const otherOrganizationRun = await generateRentCharges(
      "2030-06",
      otherOrganizationId,
      otherUserId,
    );
    const [[charge]] = (await pool.execute(
      "SELECT CAST(amount_due AS CHAR) AS amount_due,DATE_FORMAT(due_date,'%Y-%m-%d') AS due_date FROM rent_charges WHERE organization_id=? AND lease_id=? AND billing_period='2030-06'",
      [organizationId, fullMonthLeaseId],
    )) as unknown as [[{ amount_due: string; due_date: string }], unknown];
    const [[partialCount]] = (await pool.execute(
      "SELECT COUNT(*) AS count FROM rent_charges WHERE organization_id=? AND lease_id=? AND billing_period='2030-06'",
      [organizationId, partialMonthLeaseId],
    )) as unknown as [[{ count: number }], unknown];

    assert.equal(firstRun.createdCount, 1);
    assert.equal(repeatedRun.createdCount, 0);
    assert.equal(otherOrganizationRun.createdCount, 0);
    assert.equal(charge.amount_due, "1000.00");
    assert.equal(charge.due_date, "2030-06-05");
    assert.equal(Number(partialCount.count), 0);
  } finally {
    if (organizationId) {
      await pool.execute("DELETE FROM rent_charges WHERE organization_id=?", [organizationId]);
      if (otherOrganizationId) {
        await pool.execute("DELETE FROM rent_charges WHERE organization_id=?", [otherOrganizationId]);
      }
      if (userId) await pool.execute("DELETE FROM audit_logs WHERE user_id=?", [userId]);
      if (otherUserId) await pool.execute("DELETE FROM audit_logs WHERE user_id=?", [otherUserId]);
      await pool.execute("DELETE FROM leases WHERE organization_id=?", [organizationId]);
      await pool.execute("DELETE FROM units WHERE organization_id=?", [organizationId]);
      await pool.execute("DELETE FROM buildings WHERE organization_id=?", [organizationId]);
      await pool.execute("DELETE FROM tenants WHERE organization_id=?", [organizationId]);
      if (userId) await pool.execute("DELETE FROM users WHERE id=?", [userId]);
      await pool.execute("DELETE FROM organizations WHERE id=?", [organizationId]);
      if (otherUserId) await pool.execute("DELETE FROM users WHERE id=?", [otherUserId]);
      if (otherOrganizationId) await pool.execute("DELETE FROM organizations WHERE id=?", [otherOrganizationId]);
    }
  }
});
