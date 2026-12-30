import mysql, { type PoolConnection, type RowDataPacket } from "mysql2/promise";
import { env } from "../config/env.js";
import { pool } from "./pool.js";
import { runUserMigration } from "../modules/users/user.migration.js";
import { runBuildingMigration } from "../modules/buildings/building.migration.js";
import { runTenantMigration } from "../modules/tenants/tenant.migration.js";
import { runTenantPortalMigration } from "../modules/tenants/tenant-portal.migration.js";
import { runTenantAssignmentMigration } from "../modules/tenants/tenant-assignment.migration.js";
import { runFloorMigration } from "../modules/floors/floor.migration.js";
import { runUnitMigration } from "../modules/units/unit.migration.js";
import { runLeaseMigration } from "../modules/leases/lease.migration.js";
import { runRentChargeMigration } from "../modules/payments/rent-charge.migration.js";
import { runPaymentMigration } from "../modules/payments/payment.migration.js";
import { runPaymentAllocationMigration } from "../modules/payments/payment-allocation.migration.js";
import { runMaintenanceMigration } from "../modules/maintenance/maintenance.migration.js";
import { runDocumentMigration } from "../modules/documents/document.migration.js";
import { runNotificationMigration } from "../modules/notifications/notification.migration.js";
import { runAuditLogMigration } from "../modules/audit-logs/audit-log.migration.js";
import { runOrganizationMigration } from "../modules/organizations/organization.migration.js";
import { runAdvancedMigration } from "../modules/advanced/advanced.migration.js";

type Migration = {
  name: string;
  run: (connection: PoolConnection) => Promise<void>;
};

const migrations: Migration[] = [
  { name: "users/001_users", run: runUserMigration },
  { name: "buildings/001_buildings", run: runBuildingMigration },
  { name: "tenants/001_tenants", run: runTenantMigration },
  { name: "tenants/002_tenant_portal", run: runTenantPortalMigration },
  { name: "floors/001_floors", run: runFloorMigration },
  { name: "units/001_units", run: runUnitMigration },
  { name: "leases/001_leases", run: runLeaseMigration },
  { name: "payments/001_rent_charges", run: runRentChargeMigration },
  { name: "payments/002_payments", run: runPaymentMigration },
  { name: "maintenance/001_maintenance_requests", run: runMaintenanceMigration },
  { name: "documents/001_documents", run: runDocumentMigration },
  { name: "notifications/001_notifications", run: runNotificationMigration },
  { name: "audit-logs/001_audit_logs", run: runAuditLogMigration },
  { name: "organizations/001_multi_tenancy", run: runOrganizationMigration },
  { name: "payments/003_payment_allocations", run: runPaymentAllocationMigration },
  { name: "tenants/003_tenant_user_assignment", run: runTenantAssignmentMigration },
  { name: "advanced/001_operations_and_payments", run: runAdvancedMigration },
];

async function ensureDatabaseExists(): Promise<void> {
  if (env.nodeEnv === "production") return;

  if (!/^[A-Za-z0-9_]+$/.test(env.databaseName)) {
    throw new Error("DATABASE_NAME may contain only letters, numbers, and underscores");
  }

  const connection = await mysql.createConnection({
    host: env.databaseHost,
    port: env.databasePort,
    user: env.databaseUser,
    password: env.databasePassword,
    multipleStatements: false,
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await connection.end();
  }
}

export async function runAllMigrations(
  connection: PoolConnection,
): Promise<void> {
  for (const migration of migrations) {
    const [applied] = await connection.execute<RowDataPacket[]>(
      "SELECT name FROM schema_migrations WHERE name = ?",
      [migration.name],
    );
    if (applied.length > 0) continue;

    await migration.run(connection);
    await connection.execute(
      "INSERT INTO schema_migrations (name) VALUES (?)",
      [migration.name],
    );
  }
}

export async function migrateDatabase(): Promise<void> {
  await ensureDatabaseExists();

  const connection = await pool.getConnection();
  const lockName = `schema-migrations:${env.databaseName}`.slice(0, 64);
  let lockAcquired = false;

  try {
    const [lockRows] = await connection.execute<RowDataPacket[]>(
      "SELECT GET_LOCK(?, 30) AS acquired",
      [lockName],
    );
    if (Number(lockRows[0]?.acquired) !== 1) {
      throw new Error("Could not acquire the database migration lock");
    }
    lockAcquired = true;

    await connection.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(191) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    );
    await runAllMigrations(connection);
  } finally {
    try {
      if (lockAcquired) {
        await connection.execute("SELECT RELEASE_LOCK(?)", [lockName]);
      }
    } finally {
      connection.release();
    }
  }
}
