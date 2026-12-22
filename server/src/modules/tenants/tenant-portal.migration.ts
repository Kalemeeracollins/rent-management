import type { PoolConnection } from "mysql2/promise";

export async function runTenantPortalMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    ALTER TABLE tenants
      ADD COLUMN user_id BIGINT UNSIGNED NULL,
      ADD UNIQUE KEY tenant_user (user_id),
      ADD INDEX tenant_user_org (user_id),
      ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  `).catch(() => undefined);
}
