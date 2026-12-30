import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data?: unknown; error?: { message: string } };
const { answers } = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
/** Just enough of supabase-js: each table answers with its entry in `answers`. */
vi.mock("../mobile/src/lib/supabase", () => {
  const query = (name: string) => {
    const q: any = { then: (ok: any, no: any) => Promise.resolve({ data: null, error: null, ...(answers[name] as object) }).then(ok, no) };
    for (const m of ["select", "eq", "is", "gt", "order", "limit", "maybeSingle"]) q[m] = () => q;
    return q;
  };
  return { supabase: { from: query } };
});
import { dbErrorKey } from "../mobile/src/lib/db-errors";
import { loadBankTransfer, loadCallTimes } from "../mobile/src/lib/order-steps";

const set = (v: Record<string, Result>) => Object.assign(answers, v);
const offline = { error: { message: "TypeError: Network request failed" } };
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => dbErrorKey(e.message));

beforeEach(() => { for (const k of Object.keys(answers)) delete answers[k]; });

describe("loadBankTransfer", () => {
  const order = { id: "o", price_cents: 5000 };
  const bank = { bank_name: "B", bank_account_name: "A", bank_iban: "SA00" };
  beforeEach(() => set({ orders: { data: order }, app_settings: { data: bank } }));

  it("reads the order and the bank details", async () => {
    expect(await loadBankTransfer("o")).toEqual({ order, bank });
  });

  it.each(["orders", "app_settings"])("fails when %s can't be read", async (table) => {
    set({ [table]: offline });
    expect(await failure(loadBankTransfer("o"))).toBe("networkError");
  });

  it("says that an unknown order was not found", async () => {
    set({ orders: { data: null } });
    expect(await failure(loadBankTransfer("o"))).toBe("errOrderNotFound");
  });

  it("fails instead of showing empty bank details when the settings row is missing", async () => {
    set({ app_settings: { data: null } });
    expect(await failure(loadBankTransfer("o"))).not.toBeNull();
  });
});

describe("loadCallTimes", () => {
  const slots = [{ id: "s", starts_at: "2027-01-01T10:00:00Z" }];
  beforeEach(() => set({ call_slots: { data: slots }, orders: { data: { due_at: "2027-01-01T09:00:00Z" } } }));

  it("reads the open times and the deadline", async () => {
    expect(await loadCallTimes("o", "m")).toEqual({ slots, dueAt: "2027-01-01T09:00:00Z" });
  });

  it.each(["call_slots", "orders"])("fails when %s can't be read", async (table) => {
    set({ [table]: offline });
    expect(await failure(loadCallTimes("o", "m"))).toBe("networkError");
  });

  it("allows an order without a deadline and an interpreter without open times", async () => {
    set({ call_slots: { data: [] }, orders: { data: { due_at: null } } });
    expect(await loadCallTimes("o", "m")).toEqual({ slots: [], dueAt: null });
  });

  it("says that an unknown order was not found", async () => {
    set({ orders: { data: null } });
    expect(await failure(loadCallTimes("o", "m"))).toBe("errOrderNotFound");
  });
});
