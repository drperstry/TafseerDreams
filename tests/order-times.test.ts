import { describe, expect, it } from "vitest";
import { orderTimes } from "../mobile/src/lib/order-times";

const now = Date.parse("2026-12-27T12:00:00Z");
const due = "2026-12-27T18:00:00Z";
const call = "2026-12-27T15:00:00Z";
const none = { dueAt: null, late: false, callAt: null };

describe("orderTimes", () => {
  it("shows the deadline and the booked call while the order waits for an answer", () => {
    for (const status of ["paid", "in_progress"])
      expect(orderTimes({ status, due_at: due, call_slots: { starts_at: call } }, now)).toEqual({ dueAt: due, late: false, callAt: call });
  });
  it("marks a passed deadline as late", () => {
    expect(orderTimes({ status: "in_progress", due_at: "2026-12-27T11:59:59Z" }, now).late).toBe(true);
  });
  it("shows nothing before payment or once answered or closed", () => {
    for (const status of ["pending_payment", "answered", "completed", "cancelled", "expired", "refunded"])
      expect(orderTimes({ status, due_at: due, call_slots: { starts_at: call } }, now)).toEqual(none);
  });
  it("copes with a missing deadline or booking, and with a list from the API", () => {
    expect(orderTimes({ status: "paid", due_at: null, call_slots: null }, now)).toEqual(none);
    expect(orderTimes({ status: "paid", call_slots: [] }, now)).toEqual(none);
    expect(orderTimes({ status: "paid", call_slots: [{ starts_at: call }] }, now).callAt).toBe(call);
  });
});
