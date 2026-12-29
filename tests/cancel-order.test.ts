import { beforeEach, describe, expect, it, vi } from "vitest";

const { settle, cancelInvoice, intents, callFn } = vi.hoisted(() => ({
  settle: vi.fn(), cancelInvoice: vi.fn(), intents: { cancel: vi.fn(), retrieve: vi.fn() }, callFn: vi.fn(),
}));
vi.mock("../supabase/functions/_shared/stripe.ts", () => ({ stripe: { paymentIntents: intents } }));
vi.mock("../supabase/functions/_shared/moyasar.ts", () => ({ settleMoyasarOrder: settle, cancelMoyasarInvoice: cancelInvoice }));
vi.mock("../mobile/src/lib/supabase", () => ({ callFn }));
import { releaseUnpaidOrder } from "../mobile/src/lib/cancel-order";
import { cancelPendingOrder } from "../supabase/functions/_shared/cancel";

type Result = { data?: unknown; error?: unknown };
const card = { id: "o1", user_id: "u", status: "pending_payment", payment_provider: "stripe", provider_payment_id: null, payment_intent_id: "pi" };
const mada = { ...card, payment_provider: "moyasar", provider_payment_id: "inv", payment_intent_id: null };

/** Just enough of supabase-js: each query takes the next answer, and filters and updates are recorded. */
function fakeDb(...answers: Result[]) {
  const updates: unknown[] = [];
  const filters: unknown[][] = [];
  const from = () => {
    const result = { data: null, error: null, ...answers.shift() };
    const q: any = { then: (ok: any, no: any) => Promise.resolve(result).then(ok, no) };
    for (const m of ["select", "maybeSingle", "single"]) q[m] = () => q;
    q.eq = (...a: unknown[]) => { filters.push(a); return q; };
    q.update = (v: unknown) => { updates.push(v); return q; };
    return q;
  };
  return { db: { from } as any, updates, filters };
}

beforeEach(() => {
  for (const f of [settle, cancelInvoice, intents.cancel, intents.retrieve, callFn]) f.mockReset();
  intents.cancel.mockResolvedValue({});
});

describe("cancelPendingOrder", () => {
  it("cancels an unpaid card order and its intent, only for its owner", async () => {
    const { db, updates, filters } = fakeDb({ data: card }, { data: [{ id: "o1" }] });
    expect(await cancelPendingOrder(db, "o1", "u")).toBe("cancelled");
    expect(intents.cancel).toHaveBeenCalledExactlyOnceWith("pi");
    expect(updates).toEqual([{ status: "cancelled" }]);
    expect(filters.filter(([k, v]) => k === "user_id" && v === "u")).toHaveLength(2);
  });

  it("answers null for an unknown order", async () => {
    expect(await cancelPendingOrder(fakeDb({}).db, "o1", "u")).toBeNull();
  });

  it("answers the real status when the order is no longer unpaid", async () => {
    const { db, updates } = fakeDb({ data: { ...card, status: "paid" } });
    expect(await cancelPendingOrder(db, "o1", "u")).toBe("paid");
    expect(updates).toEqual([]);
    expect(intents.cancel).not.toHaveBeenCalled();
  });

  it.each(["succeeded", "processing"])("keeps the order when the card payment is %s", async (status) => {
    intents.cancel.mockRejectedValue(new Error("cannot cancel"));
    intents.retrieve.mockResolvedValue({ status });
    const { db, updates } = fakeDb({ data: card });
    expect(await cancelPendingOrder(db, "o1", "u")).toBe("pending_payment");
    expect(updates).toEqual([]);
  });

  it("still releases the order when Stripe can't be reached", async () => {
    intents.cancel.mockRejectedValue(new Error("down"));
    intents.retrieve.mockRejectedValue(new Error("down"));
    expect(await cancelPendingOrder(fakeDb({ data: card }, { data: [{ id: "o1" }] }).db, "o1", "u")).toBe("cancelled");
  });

  it("answers the real status when the webhook activated the order first", async () => {
    expect(await cancelPendingOrder(fakeDb({ data: card }, { data: [] }, { data: { status: "paid" } }).db, "o1", "u")).toBe("paid");
  });

  it("throws on a database error at every step", async () => {
    const error = new Error("db down");
    for (const answers of [[{ error }], [{ data: card }, { error }], [{ data: card }, { data: [] }, { error }]]) {
      await expect(cancelPendingOrder(fakeDb(...answers).db, "o1", "u")).rejects.toBe(error);
    }
  });

  it.each(["paid", "cancelled"])("answers %s when the Moyasar invoice settled so", async (status) => {
    settle.mockResolvedValue(status);
    const { db, updates } = fakeDb({ data: mada });
    expect(await cancelPendingOrder(db, "o1", "u")).toBe(status);
    expect(cancelInvoice).not.toHaveBeenCalled();
    expect(updates).toEqual([]);
  });

  it("cancels an unpaid Moyasar invoice and its order", async () => {
    settle.mockResolvedValue("pending_payment");
    expect(await cancelPendingOrder(fakeDb({ data: mada }, { data: [{ id: "o1" }] }).db, "o1", "u")).toBe("cancelled");
    expect(cancelInvoice).toHaveBeenCalledExactlyOnceWith("inv");
  });
});

describe("releaseUnpaidOrder", () => {
  it.each([
    [{ status: "cancelled", paid: false }, "cancelled"],
    [{ status: "pending_payment", paid: false }, "pending"],
    [{ status: "paid", paid: true }, "paid"],
    [{ status: "in_progress", paid: true }, "paid"],
    // Older payments function
    [{ ok: true }, "cancelled"],
    [{ ok: true, paid: true }, "paid"],
  ])("reads %j as %s", async (answer, outcome) => {
    callFn.mockResolvedValue(answer);
    expect(await releaseUnpaidOrder("o1")).toBe(outcome);
  });
});
