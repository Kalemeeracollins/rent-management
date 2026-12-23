import type { PoolConnection, RowDataPacket } from "mysql2/promise";

export async function runTenantAssignmentMigration(
  connection: PoolConnection,
): Promise<void> {
  const [columns] = await connection.execute<RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tenants' AND COLUMN_NAME='user_id'`,
  );
  if (columns.length === 0) {
    await connection.query(
      "ALTER TABLE tenants ADD COLUMN user_id BIGINT UNSIGNED NULL",
    );
  }

  const [indexes] = await connection.execute<RowDataPacket[]>(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tenants' AND INDEX_NAME='tenant_user_org'`,
  );
  if (indexes.length === 0) {
    await connection.query(
      "ALTER TABLE tenants ADD UNIQUE KEY tenant_user_org (organization_id,user_id)",
    );
  }

  const [constraints] = await connection.execute<RowDataPacket[]>(
    `SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tenants'
       AND COLUMN_NAME='user_id' AND REFERENCED_TABLE_NAME='users'`,
  );
  if (constraints.length === 0) {
    await connection.query(
      "ALTER TABLE tenants ADD CONSTRAINT tenants_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL",
    );
  }
}
