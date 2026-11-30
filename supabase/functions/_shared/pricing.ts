// Pure pricing logic — shared by Edge Functions and unit-tested in /tests.

export interface CommissionInput {
  priceCents: number;
  platformPercent: number; // admin-configured global commission
  overridePercent?: number | null; // per-mofaser override set by admin
  discountPercent?: number | null; // active offer discount
}

export interface CommissionResult {
  priceCents: number;
  commissionPercent: number;
  commissionCents: number;
  mofaserEarningsCents: number;
}

export function computeCommission(input: CommissionInput): CommissionResult {
  if (!Number.isInteger(input.priceCents) || input.priceCents < 0) {
    throw new Error("priceCents must be a non-negative integer");
  }
  const pct = input.overridePercent ?? input.platformPercent;
  if (pct < 0 || pct > 100) throw new Error("commission percent out of range");
  const discount = input.discountPercent ?? 0;
  if (discount < 0 || discount > 90) throw new Error("discount out of range");

  const priceCents = Math.round(input.priceCents * (1 - discount / 100));
  const commissionCents = Math.round((priceCents * pct) / 100);
  return {
    priceCents,
    commissionPercent: pct,
    commissionCents,
    mofaserEarningsCents: priceCents - commissionCents,
  };
}

/** Stripe minimum charge is ~0.50 USD / 2 SAR; below that we treat as free. */
export function isChargeable(priceCents: number, currency: string): boolean {
  const min: Record<string, number> = { sar: 200, usd: 50, aed: 200, eur: 50, kwd: 50 };
  return priceCents >= (min[currency.toLowerCase()] ?? 50);
}

export function dueDate(from: Date, slaHours: number): Date {
  return new Date(from.getTime() + slaHours * 3_600_000);
}
