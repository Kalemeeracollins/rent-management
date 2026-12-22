import type { PoolConnection } from "mysql2/promise";

export async function runLeaseMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS leases (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      unit_id BIGINT UNSIGNED NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      monthly_rent DECIMAL(15,2) NOT NULL,
      security_deposit DECIMAL(15,2) DEFAULT 0,
      payment_due_day TINYINT UNSIGNED DEFAULT 5,
      status ENUM('UPCOMING','ACTIVE','EXPIRED','TERMINATED') NOT NULL DEFAULT 'UPCOMING',
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id),
      FOREIGN KEY(unit_id) REFERENCES units(id),
      INDEX(start_date, end_date),
      INDEX(status)
    )
  `);
}