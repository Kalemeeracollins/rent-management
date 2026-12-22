import type { PoolConnection } from "mysql2/promise";

export async function runOrganizationMigration(connection: PoolConnection): Promise<void> {
  await connection.query(`
    ALTER TABLE users
      MODIFY role ENUM('SUPER_ADMIN','OWNER','MANAGER','ADMIN','ACCOUNTANT','TENANT','CARETAKER','SECURITY','CONTRACTOR','STAFF') NOT NULL
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE users
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX users_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS organizations (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      slug VARCHAR(180) NOT NULL UNIQUE,
      status ENUM('ACTIVE','SUSPENDED','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
      data_region VARCHAR(32) NOT NULL DEFAULT 'UGANDA',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS organization_memberships (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      user_id BIGINT UNSIGNED NOT NULL,
      role ENUM('SUPER_ADMIN','OWNER','MANAGER','ADMIN','ACCOUNTANT','TENANT','CARETAKER','SECURITY','CONTRACTOR','STAFF') NOT NULL,
      status ENUM('ACTIVE','INACTIVE','SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY organization_user (organization_id,user_id),
      FOREIGN KEY (organization_id) REFERENCES organizations(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS refresh_sessions (
      id CHAR(36) PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      user_id BIGINT UNSIGNED NOT NULL,
      token_hash CHAR(64) NOT NULL,
      device_name VARCHAR(150),
      ip_address VARCHAR(45),
      expires_at DATETIME NOT NULL,
      revoked_at DATETIME,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (organization_id) REFERENCES organizations(id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      INDEX user_active (user_id,revoked_at),
      INDEX expires_at (expires_at)
    )
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS mfa_secrets (
      user_id BIGINT UNSIGNED PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      secret_ciphertext VARBINARY(512) NOT NULL,
      enabled_at DATETIME,
      backup_codes_hashes JSON,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (organization_id) REFERENCES organizations(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  await connection.query(`
    INSERT IGNORE INTO organizations(name,slug,data_region)
    VALUES ('Default Organization','default-organization','UGANDA')
  `);
  await connection.query(`
    INSERT IGNORE INTO organization_memberships(organization_id,user_id,role,status)
    SELECT o.id,u.id,
      CASE
        WHEN u.role='OWNER' THEN 'OWNER'
        WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT'
        WHEN u.role='STAFF' THEN 'STAFF'
        ELSE 'ADMIN'
      END,
      'ACTIVE'
    FROM organizations o
    JOIN users u
    WHERE o.slug='default-organization'
  `);
  await connection.query(`
    UPDATE users u
    JOIN organization_memberships m ON m.user_id=u.id
    JOIN organizations o ON o.id=m.organization_id
    SET u.organization_id=o.id
    WHERE u.organization_id IS NULL
  `);
  await connection.query(`
    ALTER TABLE buildings
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX buildings_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE tenants
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX tenants_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE units
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX units_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE leases
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX leases_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE floors
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX floors_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE payments
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX payments_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE rent_charges
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX rent_charges_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    ALTER TABLE maintenance_requests
      ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id,
      ADD INDEX maintenance_organization (organization_id)
  `).catch(() => undefined);
  await connection.query(`
    UPDATE buildings b JOIN organizations o SET b.organization_id=o.id
    WHERE b.organization_id IS NULL AND o.slug='default-organization'
  `);
  await connection.query(`
    UPDATE tenants t JOIN organizations o SET t.organization_id=o.id
    WHERE t.organization_id IS NULL AND o.slug='default-organization'
  `);
  await connection.query(`
    UPDATE units u JOIN buildings b ON b.id=u.building_id
    SET u.organization_id=b.organization_id
    WHERE u.organization_id IS NULL
  `);
  await connection.query(`
    UPDATE leases l JOIN units u ON u.id=l.unit_id
    SET l.organization_id=u.organization_id
    WHERE l.organization_id IS NULL
  `);
  await connection.query(`
    UPDATE floors f JOIN buildings b ON b.id=f.building_id
    SET f.organization_id=b.organization_id
    WHERE f.organization_id IS NULL
  `);
  await connection.query(`
    UPDATE payments p JOIN leases l ON l.id=p.lease_id
    SET p.organization_id=l.organization_id
    WHERE p.organization_id IS NULL
  `);
  await connection.query(`
    UPDATE rent_charges rc JOIN leases l ON l.id=rc.lease_id
    SET rc.organization_id=l.organization_id
    WHERE rc.organization_id IS NULL
  `);
  await connection.query(`
    UPDATE maintenance_requests m JOIN buildings b ON b.id=m.building_id
    SET m.organization_id=b.organization_id
    WHERE m.organization_id IS NULL
  `);
}
