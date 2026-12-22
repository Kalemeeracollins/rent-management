import type { PoolConnection } from "mysql2/promise";

export async function runNotificationMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      recipient VARCHAR(180) NOT NULL,
      type VARCHAR(30) NOT NULL,
      subject VARCHAR(180),
      message TEXT NOT NULL,
      status ENUM('PENDING','SENT','FAILED') NOT NULL DEFAULT 'PENDING',
      sent_at DATETIME,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}