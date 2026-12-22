import type { PoolConnection } from "mysql2/promise";

export async function runUnitMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS units (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      building_id BIGINT UNSIGNED NOT NULL,
      floor_id BIGINT UNSIGNED,
      unit_number VARCHAR(50) NOT NULL,
      unit_type ENUM('SHOP','OFFICE','ROOM','OTHER') NOT NULL DEFAULT 'SHOP',
      name VARCHAR(120),
      description TEXT,
      monthly_rent DECIMAL(15,2) NOT NULL DEFAULT 0,
      status ENUM('VACANT','OCCUPIED','RESERVED','MAINTENANCE') NOT NULL DEFAULT 'VACANT',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY(building_id) REFERENCES buildings(id) ON DELETE CASCADE,
      FOREIGN KEY(floor_id) REFERENCES floors(id) ON DELETE SET NULL,
      UNIQUE(building_id, unit_number),
      INDEX(building_id),
      INDEX(status)
    )
  `);
}