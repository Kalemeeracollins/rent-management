import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { authenticate, authorize } from "../src/middleware/auth.js";
import { env } from "../src/config/env.js";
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

test("manager authentication does not require unsupported building assignment fields", () => {
  const token = jwt.sign(
    {
      id: 1,
      name: "Manager",
      email: "manager@example.com",
      role: "MANAGER",
      organizationId: 1,
    },
    env.jwtSecret,
  );
  const request = {
    header: () => `Bearer ${token}`,
  } as Request;
  let nextError: unknown;

  authenticate(
    request,
    {} as Response,
    ((error?: unknown) => {
      nextError = error;
    }) as NextFunction,
  );

  assert.equal(nextError, undefined);
  assert.equal(request.user?.role, "MANAGER");
});

test("manager role is accepted by the reporting authorization policy", () => {
  let nextError: unknown;
  const middleware = authorize("SUPER_ADMIN", "OWNER", "MANAGER");

  middleware(
    {
      user: {
        id: 1,
        name: "Manager",
        email: "manager@example.com",
        role: "MANAGER",
        organizationId: 1,
      },
    } as Request,
    {} as Response,
    ((error?: unknown) => {
      nextError = error;
    }) as NextFunction,
  );

  assert.equal(nextError, undefined);
});
