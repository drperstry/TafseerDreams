import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data?: unknown; error?: { message: string } };
const { answers } = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
/** Just enough of supabase-js: each table or function answers with its entry in `answers`. */
vi.mock("../mobile/src/lib/supabase", () => {
  const query = (name: string) => {
    const q: any = { then: (ok: any, no: any) => Promise.resolve({ data: null, error: null, ...(answers[name] as object) }).then(ok, no) };
    for (const m of ["select", "eq", "gt", "in", "order", "maybeSingle"]) q[m] = () => q;
    return q;
  };
  return { supabase: { from: query, rpc: query } };
});
import { dbErrorKey } from "../mobile/src/lib/db-errors";
import { loadOrderForm, loadReassign } from "../mobile/src/lib/order-form";

const set = (v: Record<string, Result>) => Object.assign(answers, v);
const offline = { error: { message: "TypeError: Network request failed" } };
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => dbErrorKey(e.message));

beforeEach(() => { for (const k of Object.keys(answers)) delete answers[k]; });

describe("loadOrderForm", () => {
  beforeEach(() => set({
    services: { data: { id: "s" } },
    offers: { data: { discount_percent: 20 } },
    bundle_credits: { data: [{ remaining: 2 }, { remaining: 3 }] },
    service_tiers: { data: [{ hours: 6 }, { hours: 12 }] },
    app_settings: { data: { speed_tier_hours: [6, 24] } },
  }));

  it("reads the service, offer, credits and allowed tiers", async () => {
    expect(await loadOrderForm("s", "o")).toEqual({ service: { id: "s" }, offerPercent: 20, credits: 5, tiers: [{ hours: 6 }] });
  });

  it.each(["services", "offers", "bundle_credits", "service_tiers", "app_settings"])("fails when %s can't be read", async (table) => {
    set({ [table]: offline });
    expect(await failure(loadOrderForm("s", "o"))).toBe("networkError");
  });

  it.each([undefined, ""])("does not read an offer when there is none (%j)", async (offerId) => {
    set({ offers: offline });
    expect((await loadOrderForm("s", offerId)).offerPercent).toBe(0);
  });

  it("shows the full price for an offer that no longer exists", async () => {
    set({ offers: { data: null } });
    expect((await loadOrderForm("s", "o")).offerPercent).toBe(0);
  });

  it("says that a missing service is not available", async () => {
    set({ services: { data: null } });
    expect(await failure(loadOrderForm("s"))).toBe("errServiceUnavailable");
  });
});

describe("loadReassign", () => {
  beforeEach(() => set({
    orders: { data: { dream_text: "d", mofaser_id: "m1", is_anonymous: false } },
    suggest_mofasers: { data: [{ id: "m2" }, { id: "m1" }, { id: "m3" }] },
    services: { data: [{ id: "a", mofaser_id: "m3" }, { id: "b", mofaser_id: "m2" }] },
  }));

  it("lists the other interpreters in the suggested order", async () => {
    const r = await loadReassign("o");
    expect([r.dream, r.anonymous, r.candidates.map((s) => s.id)]).toEqual(["d", false, ["b", "a"]]);
  });

  it.each(["orders", "suggest_mofasers", "services"])("fails when %s can't be read", async (table) => {
    set({ [table]: offline });
    expect(await failure(loadReassign("o"))).toBe("networkError");
  });

  it("has no candidates when only the same interpreter is suggested", async () => {
    set({ suggest_mofasers: { data: [{ id: "m1" }] }, services: offline });
    expect((await loadReassign("o")).candidates).toEqual([]);
  });

  it("says that an unknown order was not found", async () => {
    set({ orders: { data: null } });
    expect(await failure(loadReassign("o"))).toBe("errOrderNotFound");
  });
});
