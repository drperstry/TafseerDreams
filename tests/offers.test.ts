import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../supabase/functions/_shared/http.ts", () => ({
  HttpError: class extends Error { constructor(public status: number, message: string) { super(message); } },
}));
import { dbErrorKey } from "../mobile/src/lib/db-errors";
import { offerDiscount } from "../supabase/functions/_shared/offers";

/** Just enough of supabase-js: one read with a fixed answer; the filters are recorded. */
function read(answer: { data?: unknown; error?: unknown }) {
  const filters: unknown[][] = [];
  const q: any = {
    select: () => q,
    eq: (...a: unknown[]) => { filters.push(a); return q; },
    maybeSingle: () => Promise.resolve({ data: null, error: null, ...answer }),
  };
  return { result: offerDiscount({ from: () => q } as any, "of1", "m1", "s1"), filters };
}
const offer = { discount_percent: 20, expires_at: new Date(Date.now() + 60_000).toISOString(), service_id: "s1" };

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("offerDiscount", () => {
  it.each([
    ["a running offer for this service", offer, 20],
    ["an offer for every service", { ...offer, service_id: null }, 20],
    ["an offer without an end", { ...offer, expires_at: null }, 20],
    ["an offer without a discount", { ...offer, discount_percent: null }, null],
  ])("accepts %s", async (_, data, discount) => {
    const { result, filters } = read({ data });
    expect(await result).toBe(discount);
    expect(filters).toEqual([["id", "of1"], ["mofaser_id", "m1"]]);
  });

  it.each([
    ["has just expired", { ...offer, expires_at: new Date(Date.now() - 1).toISOString() }],
    ["is for another service", { ...offer, service_id: "s2" }],
    ["was removed or belongs to another interpreter", null],
  ])("refuses an offer that %s", async (_, data) => {
    await expect(read({ data }).result).rejects.toMatchObject({ status: 409, message: "offer_unavailable" });
  });

  it("does not take a database error for a missing offer", async () => {
    await expect(read({ error: new Error("db down") }).result).rejects.toMatchObject({ status: 503, message: "offer_not_checked" });
  });

  it("has a text for both refusals", () => {
    expect(dbErrorKey("offer_unavailable")).toBe("errOfferUnavailable");
    expect(dbErrorKey("offer_not_checked")).toBe("errOfferNotChecked");
  });
});
