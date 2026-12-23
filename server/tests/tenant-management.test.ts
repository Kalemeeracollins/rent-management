import assert from "node:assert/strict";
import test from "node:test";
import { tenantListSchema, tenantSchema } from "../src/validators/schemas.js";

test("tenant can be registered without a unit or lease", () => {
  const result = tenantSchema.safeParse({
    body: {
      full_name: "Amina Nankya",
      phone: "0702441908",
    },
  });
  assert.equal(result.success, true);
});

test("tenant directory accepts occupancy and profile status filters", () => {
  const result = tenantListSchema.safeParse({
    query: {
      occupancy: "NOT_OCCUPIED",
      status: "ACTIVE",
      building_id: "3",
      search: "Amina",
    },
  });
  assert.equal(result.success, true);
});

test("tenant directory rejects unsupported occupancy filters", () => {
  const result = tenantListSchema.safeParse({
    query: { occupancy: "VACANT" },
  });
  assert.equal(result.success, false);
});
