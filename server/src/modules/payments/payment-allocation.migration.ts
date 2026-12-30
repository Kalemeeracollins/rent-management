import type { PoolConnection } from "mysql2/promise";

export async function runPaymentAllocationMigration(
  connection: PoolConnection,
): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS payment_allocations (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      payment_id BIGINT UNSIGNED NOT NULL,
      rent_charge_id BIGINT UNSIGNED NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY payment_charge (payment_id,rent_charge_id),
      INDEX allocation_org_payment (organization_id,payment_id),
      INDEX allocation_org_charge (organization_id,rent_charge_id),
      FOREIGN KEY (organization_id) REFERENCES organizations(id),
      FOREIGN KEY (payment_id) REFERENCES payments(id),
      FOREIGN KEY (rent_charge_id) REFERENCES rent_charges(id),
      CONSTRAINT payment_allocation_amount_positive CHECK (amount > 0)
    )
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS payment_allocation_summaries (
      payment_id BIGINT UNSIGNED PRIMARY KEY,
      organization_id BIGINT UNSIGNED NOT NULL,
      unapplied_amount DECIMAL(15,2) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX allocation_summary_org (organization_id),
      FOREIGN KEY (organization_id) REFERENCES organizations(id),
      FOREIGN KEY (payment_id) REFERENCES payments(id)
    )
  `);
}
