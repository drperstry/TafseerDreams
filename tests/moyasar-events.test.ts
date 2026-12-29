import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../supabase/functions/_shared/http.ts", () => ({ HttpError: class extends Error {} }));
import { loadMoyasarOrder, settleMoyasarOrder } from "../supabase/functions/_shared/moyasar";

type Result = { data?: unknown; error?: unknown };
const order = {
  id: "o1", status: "pending_payment", user_id: "u", price_cents: 5000, currency: "SAR",
  payment_provider: "moyasar", provider_payment_id: "inv",
};
const payment = { id: "pay", status: "paid", amount: 5000, currency: "SAR", refunded: 0, invoice_id: "inv" };
const invoice = { id: "inv", status: "paid", amount: 5000, currency: "SAR", metadata: { order_id: "o1" }, payments: [payment] };
const down = { error: { message: "db down" } };

/** Just enough of supabase-js: orders answers from the queue in call order; writes and filters are recorded. */
function fakeDb(orders: Result[], activated: Result = {}) {
  const writes: { table: string; value: any }[] = [];
  const filters: unknown[][] = [];
  const rpc = vi.fn(async () => ({ data: null, error: null, ...activated }));
  const from = (table: string) => {
    const result = { data: null, error: null, ...(table === "orders" ? orders.shift() : {}) };
    const q: any = { then: (ok: any, no: any) => Promise.resolve(result).then(ok, no) };
    for (const m of ["select", "maybeSingle", "single"]) q[m] = () => q;
    q.eq = (...a: unknown[]) => { filters.push(a); return q; };
    q.insert = (value: any) => { writes.push({ table, value }); return q; };
    return q;
  };
  return { db: { from, rpc } as any, rpc, writes, filters };
}

/** The Moyasar API: GET answers the invoice, POST is a refund. */
const api = vi.fn();
const refunds = () => api.mock.calls.filter(([, init]) => init.method === "POST").map(([url, init]) => [url, JSON.parse(init.body)]);

beforeEach(() => {
  vi.stubGlobal("Deno", { env: { get: () => "key" } });
  vi.stubGlobal("fetch", api.mockReset().mockImplementation(async () => Response.json(invoice)));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("loadMoyasarOrder", () => {
  it("finds the order by its invoice", async () => {
    const { db, filters } = fakeDb([{ data: order }]);
    await expect(loadMoyasarOrder(db, "inv")).resolves.toEqual(order);
    expect(filters).toEqual([["payment_provider", "moyasar"], ["provider_payment_id", "inv"]]);
  });

  it("answers null when the invoice is not ours", async () => {
    await expect(loadMoyasarOrder(fakeDb([{ data: null }]).db, "inv")).resolves.toBeNull();
  });

  it("throws when the order can't be read, instead of answering that it is not ours", async () => {
    await expect(loadMoyasarOrder(fakeDb([down]).db, "inv")).rejects.toThrow("db down");
  });
});

describe("settleMoyasarOrder", () => {
  it("activates the paid order", async () => {
    const { db, rpc, writes } = fakeDb([{ data: { status: "paid" } }]);
    await expect(settleMoyasarOrder(db, order)).resolves.toBe("paid");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("activate_order", { oid: "o1" });
    expect(refunds()).toEqual([]);
    expect(writes).toEqual([]);
  });

  it("throws when activation fails", async () => {
    await expect(settleMoyasarOrder(fakeDb([], down).db, order)).rejects.toThrow("db down");
  });

  it("throws when the status after activation can't be read", async () => {
    await expect(settleMoyasarOrder(fakeDb([down]).db, order)).rejects.toThrow("unknown");
    expect(refunds()).toEqual([]);
  });

  it("refunds on the retry when the order had been cancelled just before activation", async () => {
    await expect(settleMoyasarOrder(fakeDb([down]).db, order)).rejects.toThrow("unknown");
    const { db, rpc, writes } = fakeDb([]);
    await expect(settleMoyasarOrder(db, { ...order, status: "cancelled" })).resolves.toBe("cancelled");
    expect(rpc).not.toHaveBeenCalled();
    expect(refunds()).toEqual([["https://api.moyasar.com/v1/payments/pay/refund", { amount: 5000 }]]);
    expect(writes).toMatchObject([{ table: "notifications", value: { user_id: "u" } }]);
  });

  it("refunds at once when the order is cancelled just before activation", async () => {
    await expect(settleMoyasarOrder(fakeDb([{ data: { status: "cancelled" } }]).db, order)).resolves.toBe("cancelled");
    expect(refunds()).toHaveLength(1);
  });
});
