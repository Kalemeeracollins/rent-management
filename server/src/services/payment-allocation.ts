export type RentChargeBalance = {
  id: number;
  amount_due: string;
  amount_paid: string;
};

export type PlannedChargeAllocation = {
  rentChargeId: number;
  amount: string;
  newAmountPaid: string;
};

export type PaymentAllocationPlan = {
  allocations: PlannedChargeAllocation[];
  unappliedAmount: string;
};

function toMinorUnits(value: string): bigint {
  const match = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new RangeError("Amount must be a decimal value with at most two fractional digits");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}

function fromMinorUnits(value: bigint): string {
  const whole = value / 100n;
  const fractional = String(value % 100n).padStart(2, "0");
  return `${whole}.${fractional}`;
}

export function planPaymentAllocations(
  paymentAmount: string,
  charges: readonly RentChargeBalance[],
): PaymentAllocationPlan {
  let unapplied = toMinorUnits(paymentAmount);
  if (unapplied <= 0n) throw new RangeError("Payment amount must be greater than zero");

  const allocations: PlannedChargeAllocation[] = [];
  for (const charge of charges) {
    if (unapplied === 0n) break;
    const due = toMinorUnits(charge.amount_due);
    const paid = toMinorUnits(charge.amount_paid);
    const outstanding = due - paid;
    if (outstanding <= 0n) continue;

    const allocated = outstanding < unapplied ? outstanding : unapplied;
    allocations.push({
      rentChargeId: charge.id,
      amount: fromMinorUnits(allocated),
      newAmountPaid: fromMinorUnits(paid + allocated),
    });
    unapplied -= allocated;
  }

  return {
    allocations,
    unappliedAmount: fromMinorUnits(unapplied),
  };
}
