import type { PoolConnection } from "mysql2/promise";

export async function runFloorMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS floors (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      building_id BIGINT UNSIGNED NOT NULL,
      name VARCHAR(100) NOT NULL,
      floor_number INT NOT NULL,
      description TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY(building_id) REFERENCES buildings(id) ON DELETE CASCADE,
      UNIQUE(building_id, floor_number)
    )
  `);
}