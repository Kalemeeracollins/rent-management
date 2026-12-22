import type { PoolConnection } from "mysql2/promise";

export async function runAdvancedMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS utility_meters (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      building_id BIGINT UNSIGNED NOT NULL,
      unit_id BIGINT UNSIGNED,
      meter_name VARCHAR(150) NOT NULL,
      meter_type ENUM('ELECTRICITY','WATER','GAS','GENERATOR') NOT NULL,
      multiplier DECIMAL(10,4) NOT NULL DEFAULT 1,
      status ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY meter_unique (organization_id,building_id,meter_name),
      INDEX meter_org (organization_id)
    )
  `).catch(() => undefined);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS meter_readings (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      meter_id BIGINT UNSIGNED NOT NULL,
      reading DECIMAL(15,3) NOT NULL,
      reading_date DATE NOT NULL,
      recorded_by BIGINT UNSIGNED NOT NULL,
      photo_url VARCHAR(500),
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY meter_date (meter_id,reading_date),
      INDEX reading_org (organization_id)
    )
  `).catch(() => undefined);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS security_visitors (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      building_id BIGINT UNSIGNED NOT NULL,
      visitor_name VARCHAR(150) NOT NULL,
      phone VARCHAR(30),
      purpose VARCHAR(255),
      host_name VARCHAR(150),
      check_in_at DATETIME NOT NULL,
      check_out_at DATETIME,
      id_number_encrypted VARBINARY(512),
      created_by BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX visitor_org (organization_id),
      INDEX building_checkin (building_id,check_in_at)
    )
  `).catch(() => undefined);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS security_incidents (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      building_id BIGINT UNSIGNED NOT NULL,
      incident_type VARCHAR(100) NOT NULL,
      description TEXT NOT NULL,
      severity ENUM('LOW','MEDIUM','HIGH','CRITICAL') NOT NULL DEFAULT 'MEDIUM',
      status ENUM('OPEN','INVESTIGATING','RESOLVED','CLOSED') NOT NULL DEFAULT 'OPEN',
      reported_by BIGINT UNSIGNED NOT NULL,
      resolved_at DATETIME,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX incident_org (organization_id),
      INDEX incident_status (status)
    )
  `).catch(() => undefined);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS revenue_bookings (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      building_id BIGINT UNSIGNED NOT NULL,
      booking_type ENUM('ADVERTISING','EVENT','PARKING','LOCKER') NOT NULL,
      customer_name VARCHAR(150) NOT NULL,
      phone VARCHAR(30),
      start_at DATETIME NOT NULL,
      end_at DATETIME NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      status ENUM('PENDING','CONFIRMED','CANCELLED','COMPLETED') NOT NULL DEFAULT 'PENDING',
      created_by BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX booking_org (organization_id),
      INDEX building_dates (building_id,start_at,end_at)
    )
  `).catch(() => undefined);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS payment_webhook_events (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED,
      provider ENUM('MTN','AIRTEL') NOT NULL,
      event_key VARCHAR(191) NOT NULL,
      provider_reference VARCHAR(191),
      payload_hash CHAR(64) NOT NULL,
      status ENUM('RECEIVED','PROCESSING','PROCESSED','REJECTED','DUPLICATE') NOT NULL,
      processed_at DATETIME,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY provider_event (provider,event_key),
      INDEX webhook_org (organization_id)
    )
  `).catch(() => undefined);
}
