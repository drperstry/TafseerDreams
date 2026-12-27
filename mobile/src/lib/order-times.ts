type Slot = { starts_at: string };
type OrderTimes = { status: string; due_at?: string | null; call_slots?: Slot | Slot[] | null };

/**
 * The times that matter on an order card while the order still waits for an answer:
 * the reply deadline (and whether it has passed) and the booked call. Nothing once
 * the order is answered or closed.
 */
export function orderTimes(o: OrderTimes, now = Date.now()): { dueAt: string | null; late: boolean; callAt: string | null } {
  if (o.status !== "paid" && o.status !== "in_progress") return { dueAt: null, late: false, callAt: null };
  const slot = Array.isArray(o.call_slots) ? o.call_slots[0] : o.call_slots;
  const dueAt = o.due_at ?? null;
  return { dueAt, late: !!dueAt && new Date(dueAt).getTime() < now, callAt: slot?.starts_at ?? null };
}
