import type { PoolConnection } from "mysql2/promise";

export async function runAuditLogMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED,
      action VARCHAR(80) NOT NULL,
      entity_type VARCHAR(50),
      entity_id BIGINT UNSIGNED,
      description TEXT,
      ip_address VARCHAR(45),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL,
      INDEX(created_at),
      INDEX(user_id)
    )
  `);
}