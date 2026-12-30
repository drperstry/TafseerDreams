import { read } from "./read";
import { supabase } from "./supabase";

export type LedgerEntry = { id: number; kind: string; amount_cents: number; currency: string; created_at: string };
export type EarningsData = {
  balanceCents: number;
  earnedCents: number;
  entries: LedgerEntry[];
  /** A payout account is connected (its id is not readable by clients). */
  connected: boolean;
};

/**
 * The interpreter's balance, latest entries and payout status. Throws when any part could not be read:
 * a failed read must never look like a zero balance or a payout account that is not connected.
 */
export async function loadEarnings(mofaserId: string): Promise<EarningsData> {
  const [s, e, p] = await Promise.all([
    supabase.rpc("my_earnings"),
    supabase.from("ledger_entries").select("id, kind, amount_cents, currency, created_at").eq("mofaser_id", mofaserId)
      .order("created_at", { ascending: false }).limit(50),
    supabase.rpc("my_payout_status"),
  ]);
  const sum = read<{ balance_cents: number; earned_cents: number }>(s);
  const entries = read<LedgerEntry[]>(e);
  const payout = read<{ connected: boolean }>(p);
  if (!sum || !entries || !payout) throw new Error("earnings missing");
  return { balanceCents: sum.balance_cents, earnedCents: sum.earned_cents, entries, connected: payout.connected };
}
