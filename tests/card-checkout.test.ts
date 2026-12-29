import { beforeEach, describe, expect, it, vi } from "vitest";

const { intents } = vi.hoisted(() => ({ intents: { create: vi.fn(), cancel: vi.fn() } }));
vi.mock("../supabase/functions/_shared/stripe.ts", () => ({ stripe: { paymentIntents: intents } }));
vi.mock("../supabase/functions/_shared/http.ts", () => ({
  HttpError: class extends Error { constructor(public status: number, message: string) { super(message); } },
}));
import { dbErrorKey } from "../mobile/src/lib/db-errors";
import { openCardCheckout } from "../supabase/functions/_shared/card-checkout";

type Result = { data?: unknown; error?: unknown };
const order = { id: "o1", price_cents: 5000, currency: "SAR", commission_cents: 1000 };
const refusal = { status: 503, message: "payment_not_started" };

/** Just enough of supabase-js: each query takes the next answer, and filters and updates are recorded. */
function fakeDb(...answers: Result[]) {
  const updates: unknown[] = [];
  const filters: unknown[][] = [];
  const from = () => {
    const result = { data: null, error: null, ...answers.shift() };
    const q: any = { then: (ok: any, no: any) => Promise.resolve(result).then(ok, no) };
    q.select = () => q;
    q.eq = (...a: unknown[]) => { filters.push(a); return q; };
    q.update = (v: unknown) => { updates.push(v); return q; };
    return q;
  };
  return { db: { from } as any, updates, filters };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  intents.create.mockReset().mockResolvedValue({ id: "pi", client_secret: "secret" });
  intents.cancel.mockReset().mockResolvedValue({});
});

describe("openCardCheckout", () => {
  it("hands out the client secret once the intent is saved on the order", async () => {
    const { db, updates } = fakeDb({ data: [{ id: "o1" }] });
    expect(await openCardCheckout(db, order, null)).toEqual({ client_secret: "secret" });
    expect(updates).toEqual([{ payment_intent_id: "pi" }]);
    expect(intents.cancel).not.toHaveBeenCalled();
    const [params, options] = intents.create.mock.calls[0];
    expect(params).toMatchObject({ amount: 5000, currency: "sar", metadata: { order_id: "o1" } });
    expect(params).not.toHaveProperty("transfer_data");
    expect(options).toEqual({ idempotencyKey: "order-o1" });
  });

  it("splits the payment when the interpreter has a Connect account", async () => {
    await openCardCheckout(fakeDb({ data: [{ id: "o1" }] }).db, order, "acct");
    expect(intents.create.mock.calls[0][0]).toMatchObject({ application_fee_amount: 1000, transfer_data: { destination: "acct" } });
  });

  it.each([
    ["the save fails", { error: new Error("db down") }],
    ["the order was cancelled meanwhile", { data: [] }],
  ])("cancels the intent and the unpaid order when %s", async (_, saved) => {
    const { db, updates, filters } = fakeDb(saved, {});
    await expect(openCardCheckout(db, order, null)).rejects.toMatchObject(refusal);
    expect(intents.cancel).toHaveBeenCalledExactlyOnceWith("pi");
    expect(updates[1]).toEqual({ status: "cancelled" });
    expect(filters.slice(-2)).toEqual([["id", "o1"], ["status", "pending_payment"]]);
  });

  it("releases the order when Stripe refuses to start the payment", async () => {
    intents.create.mockRejectedValue(new Error("stripe down"));
    const { db, updates } = fakeDb({});
    await expect(openCardCheckout(db, order, null)).rejects.toMatchObject(refusal);
    expect(intents.cancel).not.toHaveBeenCalled();
    expect(updates).toEqual([{ status: "cancelled" }]);
  });

  it("gives the same refusal when the clean-up fails too", async () => {
    intents.cancel.mockRejectedValue(new Error("stripe down"));
    const error = new Error("db down");
    await expect(openCardCheckout(fakeDb({ error }, { error }).db, order, null)).rejects.toMatchObject(refusal);
  });

  it("has its own text in the app", () => {
    expect(dbErrorKey("payment_not_started")).toBe("errPaymentNotStarted");
  });
});
