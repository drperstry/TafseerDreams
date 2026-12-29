import { beforeEach, describe, expect, it, vi } from "vitest";

const { refundMoyasarOrder } = vi.hoisted(() => ({ refundMoyasarOrder: vi.fn() }));
vi.mock("../supabase/functions/_shared/stripe.ts", () => ({ stripe: {} }));
vi.mock("../supabase/functions/_shared/moyasar.ts", () => ({ refundMoyasarOrder }));
import { refundOrder } from "../supabase/functions/_shared/refunds";

type Result = { data?: unknown; error?: unknown };
const order = {
  id: "o1", user_id: "u", mofaser_id: "m", status: "paid", price_cents: 5000, mofaser_earnings_cents: 4000, currency: "SAR",
  payment_provider: "moyasar", provider_payment_id: "inv", payment_intent_id: null, conversation_id: null,
};

/** Just enough of supabase-js: orders answers from the queue in call order, and every write is recorded. */
function fakeDb(orders: Result[]) {
  const writes: { table: string; value: any }[] = [];
  const from = (table: string) => {
    const result = table === "orders" ? orders.shift() ?? { data: null, error: null } : { data: null, error: null };
    const q: any = { then: (ok: any, no: any) => Promise.resolve(result).then(ok, no) };
    for (const m of ["select", "eq", "not", "or", "maybeSingle"]) q[m] = () => q;
    for (const m of ["update", "insert"]) q[m] = (value: any) => { writes.push({ table, value }); return q; };
    return q;
  };
  return { db: { from, rpc: async () => ({ data: 5000, error: null }) } as any, writes };
}

describe("refundOrder", () => {
  beforeEach(() => { refundMoyasarOrder.mockReset(); });

  it("reports a refund that happened", async () => {
    const { db, writes } = fakeDb([{ data: order }, { data: [{ id: "o1" }] }, {}]);
    expect(await refundOrder(db, "o1", "admin")).toBe(true);
    expect(refundMoyasarOrder).toHaveBeenCalledExactlyOnceWith("inv", 5000);
    expect(writes).toContainEqual({ table: "orders", value: { status: "refunded" } });
  });

  it.each(["refunded", "cancelled", "pending_payment"])("reports nothing done for a %s order", async (status) => {
    const { db, writes } = fakeDb([{ data: { ...order, status } }]);
    expect(await refundOrder(db, "o1", "admin")).toBe(false);
    expect(refundMoyasarOrder).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("reports nothing done for an unknown order or while another refund holds the claim", async () => {
    expect(await refundOrder(fakeDb([{ data: null }]).db, "o1", "admin")).toBe(false);
    expect(await refundOrder(fakeDb([{ data: order }, { data: [] }]).db, "o1", "admin")).toBe(false);
    expect(refundMoyasarOrder).not.toHaveBeenCalled();
  });

  it("throws on a database error instead of reporting nothing done", async () => {
    const error = new Error("db down");
    await expect(refundOrder(fakeDb([{ error }]).db, "o1", "admin")).rejects.toBe(error);
    await expect(refundOrder(fakeDb([{ data: order }, { error }]).db, "o1", "admin")).rejects.toBe(error);
    expect(refundMoyasarOrder).not.toHaveBeenCalled();
  });

  it("does not book the ledger when the refunded status could not be saved", async () => {
    const error = new Error("db down");
    const { db, writes } = fakeDb([{ data: order }, { data: [{ id: "o1" }] }, { error }]);
    await expect(refundOrder(db, "o1", "admin")).rejects.toBe(error);
    expect(writes.some((w) => w.table === "ledger_entries")).toBe(false);
  });

  it("queues a failed provider refund for the retry", async () => {
    refundMoyasarOrder.mockRejectedValue(new Error("provider"));
    const { db, writes } = fakeDb([{ data: order }, { data: [{ id: "o1" }] }, {}]);
    await expect(refundOrder(db, "o1", "admin")).rejects.toThrow("provider");
    expect(writes.at(-1)).toEqual({ table: "orders", value: { refund_started_at: null, status: "refund_pending" } });
  });
});
