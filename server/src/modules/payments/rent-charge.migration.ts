import type { PoolConnection } from "mysql2/promise";

export async function runRentChargeMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS rent_charges (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      unit_id BIGINT UNSIGNED NOT NULL,
      lease_id BIGINT UNSIGNED NOT NULL,
      billing_period CHAR(7) NOT NULL,
      amount_due DECIMAL(15,2) NOT NULL,
      amount_paid DECIMAL(15,2) NOT NULL DEFAULT 0,
      due_date DATE NOT NULL,
      status ENUM('UNPAID','PARTIALLY_PAID','PAID','OVERDUE') NOT NULL DEFAULT 'UNPAID',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id),
      FOREIGN KEY(unit_id) REFERENCES units(id),
      FOREIGN KEY(lease_id) REFERENCES leases(id),
      UNIQUE(lease_id, billing_period),
      INDEX(status),
      INDEX(tenant_id)
    )
  `);
}