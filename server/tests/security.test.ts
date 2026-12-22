import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response, NextFunction } from "express";
import { authorize } from "../src/middleware/auth.js";
import { roles } from "../src/types/roles.js";

test("RBAC includes every portal role", () => {
  for (const role of [
    "SUPER_ADMIN",
    "OWNER",
    "MANAGER",
    "ADMIN",
    "ACCOUNTANT",
    "TENANT",
    "CARETAKER",
    "SECURITY",
    "CONTRACTOR",
    "STAFF",
  ]) {
    assert.ok(roles.includes(role as (typeof roles)[number]));
  }
});

test("authorize rejects a role outside the allowed set", () => {
  const middleware = authorize("OWNER", "MANAGER", "ADMIN");
  let nextError: unknown;
  middleware(
    {
      user: {
        id: 1,
        name: "Tenant",
        email: "tenant@example.com",
        role: "TENANT",
        organizationId: 1,
      },
    } as Request,
    {} as Response,
    ((error?: unknown) => {
      nextError = error;
    }) as NextFunction,
  );
  assert.ok(nextError);
  assert.equal((nextError as { statusCode: number }).statusCode, 403);
});
