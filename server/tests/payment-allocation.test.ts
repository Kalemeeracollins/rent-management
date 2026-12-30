import assert from "node:assert/strict";
import test from "node:test";
import { paymentSchema } from "../src/validators/schemas.js";
import { planPaymentAllocations } from "../src/services/payment-allocation.js";

test("payment allocation distributes a payment exactly in charge order", () => {
  const plan = planPaymentAllocations("15.50", [
    { id: 1, amount_due: "10.00", amount_paid: "0.00" },
    { id: 2, amount_due: "5.00", amount_paid: "0.00" },
    { id: 3, amount_due: "8.00", amount_paid: "0.00" },
  ]);

  assert.deepEqual(plan.allocations, [
    { rentChargeId: 1, amount: "10.00", newAmountPaid: "10.00" },
    { rentChargeId: 2, amount: "5.00", newAmountPaid: "5.00" },
    { rentChargeId: 3, amount: "0.50", newAmountPaid: "0.50" },
  ]);
  assert.equal(plan.unappliedAmount, "0.00");
});

test("payment allocation preserves partial balances and reports overpayment", () => {
  const plan = planPaymentAllocations("2.00", [
    { id: 1, amount_due: "10.00", amount_paid: "9.99" },
  ]);

  assert.deepEqual(plan.allocations, [
    { rentChargeId: 1, amount: "0.01", newAmountPaid: "10.00" },
  ]);
  assert.equal(plan.unappliedAmount, "1.99");
});

test("payment allocation does not use binary floating point for cents", () => {
  const plan = planPaymentAllocations("0.30", [
    { id: 1, amount_due: "0.10", amount_paid: "0.00" },
    { id: 2, amount_due: "0.20", amount_paid: "0.00" },
  ]);

  assert.deepEqual(plan.allocations.map(({ amount }) => amount), ["0.10", "0.20"]);
  assert.equal(plan.unappliedAmount, "0.00");
});

test("payment validation preserves decimal strings and rejects excess precision", () => {
  const valid = paymentSchema.safeParse({
    body: {
      tenant_id: 1,
      unit_id: 1,
      lease_id: 1,
      amount: "12.30",
      payment_method: "CASH",
    },
  });
  const invalid = paymentSchema.safeParse({
    body: {
      tenant_id: 1,
      unit_id: 1,
      lease_id: 1,
      amount: "12.301",
      payment_method: "CASH",
    },
  });

  assert.equal(valid.success, true);
  if (valid.success) assert.equal(valid.data.body.amount, "12.30");
  assert.equal(invalid.success, false);
});
