import { read } from "./read";
import { supabase } from "./supabase";

export type BankOrder = {
  id: string; price_cents: number; currency: string; status: string; bank_submitted_at: string | null;
  services: { title: string } | null;
};
export type BankDetails = { bank_name: string | null; bank_account_name: string | null; bank_iban: string | null };
export type CallTimes = { slots: { id: string; starts_at: string }[]; dueAt: string | null };

/** The order to pay by bank transfer and the platform's bank details. Throws when either could not be read. */
export async function loadBankTransfer(orderId: string): Promise<{ order: BankOrder; bank: BankDetails }> {
  const [or, st] = await Promise.all([
    supabase.from("orders").select("id, price_cents, currency, status, bank_submitted_at, services(title)").eq("id", orderId).maybeSingle(),
    supabase.from("app_settings").select("bank_name, bank_account_name, bank_iban").eq("id", 1).maybeSingle(),
  ]);
  const order = read<BankOrder>(or);
  const bank = read<BankDetails>(st);
  if (!order) throw new Error("order not found");
  if (!bank) throw new Error("bank details missing");
  return { order, bank };
}

/**
 * The interpreter's open call times and the deadline of the order. Throws when either could not be read:
 * without the deadline, a time that extends it would not say so.
 */
export async function loadCallTimes(orderId: string, mofaserId: string): Promise<CallTimes> {
  const [sl, or] = await Promise.all([
    supabase.from("call_slots").select("id, starts_at").eq("mofaser_id", mofaserId).is("order_id", null)
      .gt("starts_at", new Date(Date.now() + 15 * 60_000).toISOString()).order("starts_at").limit(50),
    supabase.from("orders").select("due_at").eq("id", orderId).maybeSingle(),
  ]);
  const order = read<{ due_at: string | null }>(or);
  if (!order) throw new Error("order not found");
  return { slots: read<CallTimes["slots"]>(sl) ?? [], dueAt: order.due_at };
}
