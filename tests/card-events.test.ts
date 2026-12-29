import { beforeEach, describe, expect, it, vi } from "vitest";

const { refund } = vi.hoisted(() => ({ refund: vi.fn() }));
vi.mock("../supabase/functions/_shared/stripe.ts", () => ({ stripe: { refunds: { create: refund } } }));
import { cardPaymentCanceled, cardPaymentSucceeded } from "../supabase/functions/_shared/card-events";

type Result = { data?: unknown; error?: unknown };
const order = { id: "o1", status: "pending_payment", user_id: "u", price_cents: 5000, currency: "SAR", payment_intent_id: "pi" };
const pi = { id: "pi", amount_received: 5000, currency: "sar", metadata: { order_id: "o1" } };
const down = { error: { message: "db down" } };

/** Just enough of supabase-js: orders answers from the queue in call order; writes and filters are recorded. */
function fakeDb(orders: Result[], activated: Result = {}) {
  const writes: { table: string; value: any }[] = [];
  const filters: unknown[][] = [];
  const rpc = vi.fn(async () => ({ data: null, error: null, ...activated }));
  const from = (table: string) => {
    const answer = table === "orders" ? orders.shift() : table === "profiles" ? { data: [{ id: "admin" }] } : {};
    const result = { data: null, error: null, ...answer };
    const q: any = { then: (ok: any, no: any) => Promise.resolve(result).then(ok, no) };
    for (const m of ["select", "maybeSingle", "single"]) q[m] = () => q;
    q.eq = (...a: unknown[]) => { if (table === "orders") filters.push(a); return q; };
    for (const m of ["update", "insert"]) q[m] = (value: any) => { writes.push({ table, value }); return q; };
    return q;
  };
  return { db: { from, rpc } as any, rpc, writes, filters };
}

beforeEach(() => { refund.mockReset().mockResolvedValue({}); });

describe("cardPaymentSucceeded", () => {
  it("activates the paid order", async () => {
    const { db, rpc, writes } = fakeDb([{ data: order }, { data: { status: "paid" } }]);
    await cardPaymentSucceeded(db, pi);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("activate_order", { oid: "o1" });
    expect(refund).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("throws when the order can't be read, instead of reporting a mismatch", async () => {
    const { db, rpc, writes } = fakeDb([down]);
    await expect(cardPaymentSucceeded(db, pi)).rejects.toThrow("db down");
    expect(rpc).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("throws when activation fails", async () => {
    await expect(cardPaymentSucceeded(fakeDb([{ data: order }], down).db, pi)).rejects.toThrow("db down");
  });

  it("throws when the status after activation can't be read", async () => {
    await expect(cardPaymentSucceeded(fakeDb([{ data: order }, down]).db, pi)).rejects.toThrow("unknown");
    expect(refund).not.toHaveBeenCalled();
  });

  it.each([
    ["the order is missing", null, pi],
    ["it is another payment", { ...order, payment_intent_id: "other" }, pi],
    ["the amount is too low", order, { ...pi, amount_received: 4999 }],
    ["the currency differs", order, { ...pi, currency: "usd" }],
  ])("tells the admins and does not activate when %s", async (_, row, intent) => {
    const { db, rpc, writes } = fakeDb([{ data: row }]);
    await cardPaymentSucceeded(db, intent);
    expect(rpc).not.toHaveBeenCalled();
    expect(writes).toHaveLength(1);
    expect(writes[0].value[0]).toMatchObject({ user_id: "admin", data: { type: "payment_mismatch", order_id: "o1" } });
  });

  it.each([
    ["was already cancelled", [{ data: { ...order, status: "cancelled" } }]],
    ["is cancelled just before activation", [{ data: order }, { data: { status: "cancelled" } }]],
  ])("refunds once when the order %s", async (_, answers) => {
    const { db, writes } = fakeDb(answers);
    await cardPaymentSucceeded(db, pi);
    expect(refund).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payment_intent: "pi" }), { idempotencyKey: "late-refund-pi" },
    );
    expect(writes).toMatchObject([{ table: "notifications", value: { user_id: "u" } }]);
  });

  it("ignores a payment that is not for an order", async () => {
    const { db, filters } = fakeDb([]);
    await cardPaymentSucceeded(db, { ...pi, metadata: {} });
    expect(filters).toEqual([]);
  });
});

describe("cardPaymentCanceled", () => {
  it("cancels only the unpaid order of this payment", async () => {
    const { db, writes, filters } = fakeDb([{}]);
    await cardPaymentCanceled(db, pi);
    expect(writes).toEqual([{ table: "orders", value: { status: "cancelled" } }]);
    expect(filters).toEqual([["id", "o1"], ["payment_intent_id", "pi"], ["status", "pending_payment"]]);
  });

  it("throws on a database error", async () => {
    await expect(cardPaymentCanceled(fakeDb([down]).db, pi)).rejects.toThrow("db down");
  });
});
