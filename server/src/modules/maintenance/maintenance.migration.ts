import type { PoolConnection } from "mysql2/promise";

export async function runMaintenanceMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS maintenance_requests (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      request_number VARCHAR(40) NOT NULL UNIQUE,
      building_id BIGINT UNSIGNED NOT NULL,
      unit_id BIGINT UNSIGNED,
      tenant_id BIGINT UNSIGNED,
      title VARCHAR(180) NOT NULL,
      description TEXT,
      priority ENUM('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM',
      status ENUM('OPEN','IN_PROGRESS','ON_HOLD','COMPLETED','CANCELLED') NOT NULL DEFAULT 'OPEN',
      assigned_to BIGINT UNSIGNED,
      estimated_cost DECIMAL(15,2) DEFAULT 0,
      actual_cost DECIMAL(15,2) DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      resolved_at DATETIME,
      FOREIGN KEY(building_id) REFERENCES buildings(id),
      FOREIGN KEY(unit_id) REFERENCES units(id) ON DELETE SET NULL,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id) ON DELETE SET NULL,
      FOREIGN KEY(assigned_to) REFERENCES users(id),
      INDEX(status),
      INDEX(priority)
    )
  `);
}