import { pool } from "../database/pool.js";
import { AppError } from "../errors/AppError.js";
import { planPaymentAllocations } from "./payment-allocation.js";

export async function recordPayment(
  input: {
    organizationId: number;
    tenantId: number;
    unitId: number;
    leaseId: number;
    amount: string;
    paymentDate?: string;
    paymentMethod: string;
    transactionReference?: string;
    periodFrom?: string;
    periodTo?: string;
    notes?: string;
  },
  userId: number,
  ip?: string,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[lease]] = (await connection.execute(
      "SELECT tenant_id,unit_id,status FROM leases WHERE id=? AND organization_id=? FOR UPDATE",
      [input.leaseId, input.organizationId],
    )) as [
      Array<{ tenant_id: number; unit_id: number; status: string }>,
      unknown,
    ];
    if (
      !lease ||
      lease.tenant_id !== input.tenantId ||
      lease.unit_id !== input.unitId ||
      lease.status !== "ACTIVE"
    )
      throw new AppError(422, "Tenant, unit, and active lease do not match");
    const [[tenant]] = (await connection.execute(
      "SELECT id FROM tenants WHERE id=? AND organization_id=? AND status='ACTIVE'",
      [input.tenantId, input.organizationId],
    )) as [Array<{ id: number }>, unknown];
    const [[unit]] = (await connection.execute(
      "SELECT id FROM units WHERE id=? AND organization_id=?",
      [input.unitId, input.organizationId],
    )) as [Array<{ id: number }>, unknown];
    if (!tenant || !unit) throw new AppError(404, "Tenant or unit not found");
    const receipt = `MBC-${new Date().getFullYear()}-${Date.now().toString().slice(-8)}`;
    const [insert] = await connection.execute(
      "INSERT INTO payments (receipt_number,organization_id,tenant_id,unit_id,lease_id,amount,payment_date,payment_method,transaction_reference,period_from,period_to,notes,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        receipt,
        input.organizationId,
        input.tenantId,
        input.unitId,
        input.leaseId,
        input.amount,
        input.paymentDate ?? new Date(),
        input.paymentMethod,
        input.transactionReference ?? null,
        input.periodFrom ?? null,
        input.periodTo ?? null,
        input.notes ?? null,
        userId,
      ],
    );
    const paymentId = (insert as { insertId: number }).insertId;
    const [charges] = await connection.execute(
      "SELECT id,CAST(amount_due AS CHAR) AS amount_due,CAST(amount_paid AS CHAR) AS amount_paid FROM rent_charges WHERE lease_id=? AND organization_id=? AND status IN ('UNPAID','PARTIALLY_PAID','OVERDUE') ORDER BY due_date,id FOR UPDATE",
      [input.leaseId, input.organizationId],
    );
    const allocationPlan = planPaymentAllocations(
      input.amount,
      charges as Array<{
        id: number;
        amount_due: string;
        amount_paid: string;
      }>,
    );
    for (const allocation of allocationPlan.allocations) {
      await connection.execute(
        "INSERT INTO payment_allocations(organization_id,payment_id,rent_charge_id,amount) VALUES(?,?,?,?)",
        [
          input.organizationId,
          paymentId,
          allocation.rentChargeId,
          allocation.amount,
        ],
      );
      await connection.execute(
        "UPDATE rent_charges SET amount_paid=?,status=CASE WHEN ?>=amount_due THEN 'PAID' WHEN due_date<CURDATE() THEN 'OVERDUE' ELSE 'PARTIALLY_PAID' END WHERE id=?",
        [
          allocation.newAmountPaid,
          allocation.newAmountPaid,
          allocation.rentChargeId,
        ],
      );
    }
    await connection.execute(
      "INSERT INTO payment_allocation_summaries(organization_id,payment_id,unapplied_amount) VALUES(?,?,?)",
      [
        input.organizationId,
        paymentId,
        allocationPlan.unappliedAmount,
      ],
    );
    await connection.execute(
      "INSERT INTO audit_logs (user_id,action,entity_type,entity_id,description,ip_address) VALUES (?,?,?,?,?,?)",
      [
        userId,
        "RECORD_PAYMENT",
        "PAYMENT",
        paymentId,
        `Payment ${receipt} recorded`,
        ip ?? null,
      ],
    );
    await connection.commit();
    return {
      id: paymentId,
      receiptNumber: receipt,
      unappliedAmount: allocationPlan.unappliedAmount,
    };
  } catch (error) {
    await connection.rollback();
    if ((error as { code?: string }).code === "ER_DUP_ENTRY")
      throw new AppError(409, "Transaction reference already exists");
    throw error;
  } finally {
    connection.release();
  }
}

export async function getReceipt(id: number, organizationId: number) {
  const [rows] = await pool.execute(
    "SELECT p.id,p.receipt_number,p.payment_date,p.amount,p.payment_method,p.transaction_reference,p.period_from,p.period_to,t.full_name,t.business_name,u.unit_number,b.name AS building,usr.name AS recorded_by,COALESCE((SELECT SUM(rc.amount_due-rc.amount_paid) FROM rent_charges rc WHERE rc.tenant_id=p.tenant_id AND rc.organization_id=p.organization_id),0) AS remaining_balance,(SELECT CAST(ps.unapplied_amount AS CHAR) FROM payment_allocation_summaries ps WHERE ps.payment_id=p.id AND ps.organization_id=p.organization_id) AS unapplied_amount FROM payments p JOIN tenants t ON t.id=p.tenant_id AND t.organization_id=p.organization_id JOIN units u ON u.id=p.unit_id AND u.organization_id=p.organization_id JOIN buildings b ON b.id=u.building_id AND b.organization_id=p.organization_id JOIN users usr ON usr.id=p.recorded_by WHERE p.id=? AND p.organization_id=?",
    [id, organizationId],
  );
  if (!(rows as unknown[]).length) throw new AppError(404, "Payment not found");
  const [allocations] = await pool.execute(
    "SELECT pa.amount,rc.billing_period,rc.due_date FROM payment_allocations pa JOIN rent_charges rc ON rc.id=pa.rent_charge_id AND rc.organization_id=pa.organization_id WHERE pa.payment_id=? AND pa.organization_id=? ORDER BY rc.due_date,rc.id",
    [id, organizationId],
  );
  return { ...(rows as Record<string, unknown>[])[0], allocations };
}
