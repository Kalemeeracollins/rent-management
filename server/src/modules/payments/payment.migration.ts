import type { PoolConnection } from "mysql2/promise";

export async function runPaymentMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      receipt_number VARCHAR(50) NOT NULL UNIQUE,
      tenant_id BIGINT UNSIGNED NOT NULL,
      unit_id BIGINT UNSIGNED NOT NULL,
      lease_id BIGINT UNSIGNED NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      payment_date DATE NOT NULL,
      payment_method ENUM('CASH','MOBILE_MONEY','BANK','OTHER') NOT NULL,
      transaction_reference VARCHAR(120) UNIQUE,
      period_from DATE,
      period_to DATE,
      notes TEXT,
      recorded_by BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id),
      FOREIGN KEY(unit_id) REFERENCES units(id),
      FOREIGN KEY(lease_id) REFERENCES leases(id),
      FOREIGN KEY(recorded_by) REFERENCES users(id),
      INDEX(payment_date),
      INDEX(tenant_id)
    )
  `);
}