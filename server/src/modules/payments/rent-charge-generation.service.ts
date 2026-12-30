import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../database/pool.js";
import { AppError } from "../../errors/AppError.js";

const billingPeriodPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;

interface EligibleLease extends RowDataPacket {
  id: number;
  tenant_id: number;
  unit_id: number;
  amount_due: string;
  due_date: string;
}

export async function generateRentCharges(
  billingPeriod: string,
  organizationId: number,
  userId: number,
  ip?: string,
) {
  if (!billingPeriodPattern.test(billingPeriod)) {
    throw new AppError(400, "Billing period must use YYYY-MM format");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [leases] = await connection.execute<EligibleLease[]>(
      `SELECT l.id,l.tenant_id,l.unit_id,CAST(l.monthly_rent AS CHAR) AS amount_due,
         DATE_FORMAT(STR_TO_DATE(CONCAT(?,'-',LPAD(LEAST(COALESCE(l.payment_due_day,5),
           DAY(LAST_DAY(STR_TO_DATE(CONCAT(?,'-01'),'%Y-%m-%d')))),2,'0')),'%Y-%m-%d'),
           '%Y-%m-%d') AS due_date
       FROM leases l
       WHERE l.organization_id=? AND l.status='ACTIVE'
         AND l.start_date<=STR_TO_DATE(CONCAT(?,'-01'),'%Y-%m-%d')
         AND l.end_date>=LAST_DAY(STR_TO_DATE(CONCAT(?,'-01'),'%Y-%m-%d'))
       ORDER BY l.id FOR UPDATE`,
      [billingPeriod, billingPeriod, organizationId, billingPeriod, billingPeriod],
    );
    const leaseIds = leases.map((lease) => lease.id);
    let existingLeaseIds = new Set<number>();
    if (leaseIds.length > 0) {
      const placeholders = leaseIds.map(() => "?").join(",");
      const [existing] = await connection.execute<
        Array<RowDataPacket & { lease_id: number }>
      >(
        `SELECT lease_id FROM rent_charges
         WHERE organization_id=? AND billing_period=? AND lease_id IN (${placeholders})
         FOR UPDATE`,
        [organizationId, billingPeriod, ...leaseIds],
      );
      existingLeaseIds = new Set(existing.map((charge) => charge.lease_id));
    }
    const newCharges = leases.filter(
      (lease) => !existingLeaseIds.has(lease.id),
    );
    if (newCharges.length > 0) {
      const valuePlaceholders = newCharges.map(() => "(?,?,?,?,?,?,?,'UNPAID')").join(",");
      const values = newCharges.flatMap((lease) => [
        organizationId,
        lease.tenant_id,
        lease.unit_id,
        lease.id,
        billingPeriod,
        lease.amount_due,
        lease.due_date,
      ]);
      await connection.execute(
        `INSERT INTO rent_charges
          (organization_id,tenant_id,unit_id,lease_id,billing_period,amount_due,due_date,status)
         VALUES ${valuePlaceholders}`,
        values,
      );
    }
    const createdCount = newCharges.length;
    await connection.execute(
      "INSERT INTO audit_logs(user_id,action,entity_type,entity_id,description,ip_address) VALUES(?,?,?,?,?,?)",
      [
        userId,
        "GENERATE_RENT_CHARGES",
        "BILLING_RUN",
        null,
        `${createdCount} rent charges generated for ${billingPeriod}`,
        ip ?? null,
      ],
    );
    await connection.commit();
    return {
      billingPeriod,
      createdCount,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
