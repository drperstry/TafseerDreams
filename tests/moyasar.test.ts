import { describe, expect, it } from "vitest";
import {
  evaluateInvoice, parseMoyasarEvent, refundableAmount, safeEqual, safeReturnUrl, toMoyasarAmount, withParams,
  type MoyasarInvoice, callbackToken,
} from "../supabase/functions/_shared/moyasar-core";

const order = { id: "o1", price_cents: 5000, currency: "SAR", provider_payment_id: "inv1" };
const paidInvoice = (over: Partial<MoyasarInvoice> = {}): MoyasarInvoice => ({
  id: "inv1", status: "paid", amount: 5000, currency: "SAR", metadata: { order_id: "o1" },
  payments: [{ id: "pay1", status: "paid", amount: 5000, currency: "SAR", refunded: 0, invoice_id: "inv1" }],
  ...over,
});

describe("toMoyasarAmount", () => {
  it("passes SAR halalas through", () => expect(toMoyasarAmount(5000, "sar")).toBe(5000));
  it("rejects other currencies, tiny or fractional amounts", () => {
    expect(toMoyasarAmount(5000, "USD")).toBeNull();
    expect(toMoyasarAmount(99, "SAR")).toBeNull();
    expect(toMoyasarAmount(100.5, "SAR")).toBeNull();
  });
});

describe("safeEqual", () => {
  it("compares exactly", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "x")).toBe(false);
  });
});

describe("parseMoyasarEvent", () => {
  it("reads account webhooks", () => {
    expect(parseMoyasarEvent({ type: "payment_paid", secret_token: "s", data: { id: "pay1", invoice_id: "inv1" } }))
      .toEqual({ type: "payment_paid", invoiceId: "inv1", secretToken: "s" });
  });
  it("reads the invoice callback", () => {
    expect(parseMoyasarEvent({ id: "inv1", status: "paid", payments: [] }))
      .toEqual({ type: "invoice_callback", invoiceId: "inv1", secretToken: null });
  });
  it("ignores junk and payments without an invoice", () => {
    expect(parseMoyasarEvent(null)).toBeNull();
    expect(parseMoyasarEvent([1])).toBeNull();
    expect(parseMoyasarEvent({ foo: 1 })).toBeNull();
    expect(parseMoyasarEvent({ type: "payment_paid", data: { id: "pay1" } })?.invoiceId).toBeNull();
  });
});

describe("evaluateInvoice", () => {
  it("accepts a full payment of our own invoice", () => {
    const v = evaluateInvoice(paidInvoice(), order);
    expect(v.kind).toBe("paid");
  });
  it("rejects another invoice, amount, currency or order", () => {
    expect(evaluateInvoice(paidInvoice({ id: "inv2" }), order).kind).toBe("mismatch");
    expect(evaluateInvoice(paidInvoice({ amount: 4000 }), order).kind).toBe("mismatch");
    expect(evaluateInvoice(paidInvoice({ currency: "USD" }), order).kind).toBe("mismatch");
    expect(evaluateInvoice(paidInvoice({ metadata: { order_id: "o2" } }), order).kind).toBe("mismatch");
    expect(evaluateInvoice(paidInvoice(), { ...order, provider_payment_id: null }).kind).toBe("mismatch");
  });
  it("is unpaid without a full paid payment", () => {
    expect(evaluateInvoice(paidInvoice({ status: "initiated", payments: [] }), order).kind).toBe("unpaid");
    expect(evaluateInvoice(paidInvoice({
      status: "initiated", payments: [{ id: "p", status: "failed", amount: 5000, currency: "SAR" }],
    }), order).kind).toBe("unpaid");
    expect(evaluateInvoice(paidInvoice({
      payments: [{ id: "p", status: "paid", amount: 100, currency: "SAR" }],
    }), order).kind).toBe("unpaid");
  });
});

describe("refundableAmount", () => {
  const p = { id: "p", status: "paid", amount: 5000, currency: "SAR", refunded: 1000 };
  it("caps at what is left", () => {
    expect(refundableAmount(p, 5000)).toBe(4000);
    expect(refundableAmount(p, 2500)).toBe(2500);
    expect(refundableAmount({ ...p, refunded: 5000 }, 5000)).toBe(0);
    expect(refundableAmount(p, -10)).toBe(0);
  });
});

describe("return urls", () => {
  it("allows https, the app scheme and localhost only", () => {
    expect(safeReturnUrl("https://app.example/orders", "x")).toBe("https://app.example/orders");
    expect(safeReturnUrl("tafseer://orders", "x")).toBe("tafseer://orders");
    expect(safeReturnUrl("http://localhost:8081/orders", "x")).toBe("http://localhost:8081/orders");
    expect(safeReturnUrl("http://evil.example/", "x")).toBe("x");
    expect(safeReturnUrl("javascript:alert(1)", "x")).toBe("x");
    expect(safeReturnUrl(42, "x")).toBe("x");
  });
  it("appends params", () => {
    expect(withParams("tafseer://orders", { a: "1" })).toBe("tafseer://orders?a=1");
    expect(withParams("https://x/o?b=2#h", { a: "1" })).toBe("https://x/o?b=2&a=1#h");
  });
});

describe("callbackToken", () => {
  it("is deterministic per order and differs between orders and secrets", async () => {
    const a = await callbackToken("secret", "order-1");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await callbackToken("secret", "order-1")).toBe(a);
    expect(await callbackToken("secret", "order-2")).not.toBe(a);
    expect(await callbackToken("other", "order-1")).not.toBe(a);
    expect(a).not.toContain("secret");
  });
});
