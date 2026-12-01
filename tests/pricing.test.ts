import { describe, expect, it } from "vitest";
import { computeCommission, dueDate, isChargeable, resolveTierPrice } from "../supabase/functions/_shared/pricing";
import { chunk, maskContactInfo } from "../supabase/functions/_shared/text";

describe("computeCommission", () => {
  it("applies the global platform percentage", () => {
    expect(computeCommission({ priceCents: 5000, platformPercent: 20 })).toEqual({
      priceCents: 5000, commissionPercent: 20, commissionCents: 1000, mofaserEarningsCents: 4000,
    });
  });
  it("prefers the per-mofaser override, even 0%", () => {
    expect(computeCommission({ priceCents: 5000, platformPercent: 20, overridePercent: 0 }).commissionCents).toBe(0);
    expect(computeCommission({ priceCents: 5000, platformPercent: 20, overridePercent: 10 }).mofaserEarningsCents).toBe(4500);
  });
  it("applies offer discount before commission", () => {
    const r = computeCommission({ priceCents: 10000, platformPercent: 15, discountPercent: 25 });
    expect(r.priceCents).toBe(7500);
    expect(r.commissionCents).toBe(1125);
    expect(r.commissionCents + r.mofaserEarningsCents).toBe(r.priceCents);
  });
  it("never loses a cent to rounding", () => {
    for (let p = 0; p < 3000; p += 37) {
      const r = computeCommission({ priceCents: p, platformPercent: 17.5, discountPercent: 13 });
      expect(r.commissionCents + r.mofaserEarningsCents).toBe(r.priceCents);
    }
  });
  it("rejects invalid input", () => {
    expect(() => computeCommission({ priceCents: -1, platformPercent: 10 })).toThrow();
    expect(() => computeCommission({ priceCents: 10.5, platformPercent: 10 })).toThrow();
    expect(() => computeCommission({ priceCents: 100, platformPercent: 101 })).toThrow();
    expect(() => computeCommission({ priceCents: 100, platformPercent: 10, discountPercent: 95 })).toThrow();
  });
});

describe("helpers", () => {
  it("isChargeable respects currency minimums", () => {
    expect(isChargeable(199, "SAR")).toBe(false);
    expect(isChargeable(200, "sar")).toBe(true);
    expect(isChargeable(50, "USD")).toBe(true);
  });
  it("dueDate adds SLA hours", () => {
    expect(dueDate(new Date("2026-01-01T00:00:00Z"), 6).toISOString()).toBe("2026-01-01T06:00:00.000Z");
  });
  it("masks phones, emails and messenger links (incl. Arabic digits)", () => {
    const m = maskContactInfo("راسلني 0551234567 أو ٠٥٥١٢٣٤٥٦٧ a.b@c.com wa.me/123 t.me/x");
    expect(m).not.toMatch(/055|٠٥٥|@|wa\.me|t\.me/);
    expect(maskContactInfo("رأيت 3 قطط")).toBe("رأيت 3 قطط");
  });
  it("chunk splits arrays", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe("resolveTierPrice", () => {
  const service = { kind: "text", priceCents: 3000, bundleSize: 1 };
  const tiers = [
    { hours: 6, price_cents: 7000, active: true },
    { hours: 24, price_cents: 4000, active: true },
    { hours: 48, price_cents: 2500, active: false },
  ];
  const allowedHours = [6, 24, 48];
  it("uses the service price without a tier", () => {
    expect(resolveTierPrice({ service, tiers, allowedHours })).toEqual({ priceCents: 3000, tierHours: null });
    expect(resolveTierPrice({ service, tiers, allowedHours, tierHours: null, useCredit: true }).priceCents).toBe(3000);
  });
  it("uses the tier row price, never a client price", () => {
    expect(resolveTierPrice({ service, tiers, allowedHours, tierHours: 6 })).toEqual({ priceCents: 7000, tierHours: 6 });
    expect(resolveTierPrice({ service, tiers, allowedHours, tierHours: 24 }).priceCents).toBe(4000);
  });
  it("tier price then goes through offers and commission", () => {
    const { priceCents } = resolveTierPrice({ service, tiers, allowedHours, tierHours: 6 });
    const c = computeCommission({ priceCents, platformPercent: 20, discountPercent: 10 });
    expect(c.priceCents).toBe(6300);
    expect(c.commissionCents + c.mofaserEarningsCents).toBe(6300);
  });
  it("rejects inactive, missing, disallowed and non-eligible tiers", () => {
    const bad = (o: Partial<Parameters<typeof resolveTierPrice>[0]>) =>
      expect(() => resolveTierPrice({ service, tiers, allowedHours, tierHours: 6, ...o })).toThrow("tier_unavailable");
    bad({ tierHours: 48 }); // inactive
    bad({ tierHours: 12 }); // no row
    bad({ allowedHours: [24, 48] }); // admin removed 6h
    bad({ tierHours: 6.5 });
    bad({ useCredit: true });
    bad({ service: { ...service, bundleSize: 3 } });
    bad({ service: { ...service, kind: "voice_call" } });
    bad({ service: { ...service, priceCents: 0 } }); // free services have no tiers
  });
});
