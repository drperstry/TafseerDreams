import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data?: unknown; error?: { message: string } };
const { answers } = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
/** Just enough of supabase-js: each table or function answers with its entry in `answers`. */
vi.mock("../mobile/src/lib/supabase", () => {
  const query = (name: string) => {
    const q: any = { then: (ok: any, no: any) => Promise.resolve({ data: null, error: null, ...(answers[name] as object) }).then(ok, no) };
    for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
    return q;
  };
  return { supabase: { from: query, rpc: query } };
});
import { dbErrorKey } from "../mobile/src/lib/db-errors";
import { loadEarnings } from "../mobile/src/lib/earnings";

const set = (v: Record<string, Result>) => Object.assign(answers, v);
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => dbErrorKey(e.message));
const PARTS = ["my_earnings", "ledger_entries", "my_payout_status"];
const entry = { id: 1, kind: "earning", amount_cents: 4000, currency: "SAR", created_at: "2026-12-30T10:00:00Z" };

beforeEach(() => set({
  my_earnings: { data: { balance_cents: 3000, earned_cents: 4000 }, error: undefined },
  ledger_entries: { data: [entry], error: undefined },
  my_payout_status: { data: { connected: true }, error: undefined },
}));

describe("loadEarnings", () => {
  it("reads the balance, the entries and the payout status", async () => {
    expect(await loadEarnings("m")).toEqual({ balanceCents: 3000, earnedCents: 4000, entries: [entry], connected: true });
  });

  it("shows zero and no entries for a new interpreter", async () => {
    set({ my_earnings: { data: { balance_cents: 0, earned_cents: 0 } }, ledger_entries: { data: [] }, my_payout_status: { data: { connected: false } } });
    expect(await loadEarnings("m")).toEqual({ balanceCents: 0, earnedCents: 0, entries: [], connected: false });
  });

  it.each(PARTS)("fails when %s can't be read", async (part) => {
    set({ [part]: { data: null, error: { message: "TypeError: Network request failed" } } });
    expect(await failure(loadEarnings("m"))).toBe("networkError");
  });

  it.each(PARTS)("fails instead of showing zero when %s answers nothing", async (part) => {
    set({ [part]: { data: null } });
    expect(await failure(loadEarnings("m"))).toBe("errGeneral");
  });
});
