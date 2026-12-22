import type { PoolConnection } from "mysql2/promise";

export async function runTenantMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS tenants (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      tenant_number VARCHAR(40) NOT NULL UNIQUE,
      full_name VARCHAR(150) NOT NULL,
      business_name VARCHAR(180),
      phone VARCHAR(30) NOT NULL,
      email VARCHAR(180),
      address VARCHAR(255),
      national_id_optional VARCHAR(80),
      emergency_contact VARCHAR(150),
      status ENUM('ACTIVE','INACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX(phone),
      INDEX(status)
    )
  `);
}
