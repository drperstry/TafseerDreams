import { supabase } from "./supabase";
import type { Service, ServiceTier } from "./types";

export type Candidate = Service & { profiles: { display_name: string } };
export type OrderFormData = { service: Candidate; offerPercent: number; credits: number; tiers: ServiceTier[] };
export type ReassignData = { dream: string; anonymous: boolean; candidates: Candidate[] };

const SERVICE_COLS = "*, profiles!services_mofaser_id_fkey(display_name)";

/** The rows of a read. A failed read throws, so it is never taken for "nothing there". */
function read<T>(res: { data: unknown; error: { message: string } | null }): T | null {
  if (res.error) throw new Error(res.error.message);
  return res.data as T | null;
}

/**
 * All that decides the price on the order form. Throws when any part could not be read:
 * a form without its offer, credit or speed tiers would show a wrong price.
 */
export async function loadOrderForm(serviceId: string, offerId?: string): Promise<OrderFormData> {
  const [sv, of, cr, tr, st] = await Promise.all([
    supabase.from("services").select(SERVICE_COLS).eq("id", serviceId).maybeSingle(),
    offerId ? supabase.from("offers").select("discount_percent").eq("id", offerId).maybeSingle() : { data: null, error: null },
    // Prepaid bundle credits for this service (RLS: own rows only).
    supabase.from("bundle_credits").select("remaining").eq("service_id", serviceId).eq("revoked", false)
      .gt("remaining", 0).gt("expires_at", new Date().toISOString()),
    // Speed tiers of this service, limited to the admin-allowed hours.
    supabase.from("service_tiers").select("*").eq("service_id", serviceId).eq("active", true).order("hours"),
    supabase.from("app_settings").select("speed_tier_hours").eq("id", 1).maybeSingle(),
  ]);
  const service = read<Candidate>(sv);
  if (!service) throw new Error("service unavailable");
  const allowed = read<{ speed_tier_hours?: number[] | null }>(st)?.speed_tier_hours ?? [];
  return {
    service,
    // An offer that no longer exists: full price here, and the server asks before going on without it.
    offerPercent: read<{ discount_percent: number }>(of)?.discount_percent ?? 0,
    credits: (read<{ remaining: number }[]>(cr) ?? []).reduce((n, r) => n + r.remaining, 0),
    tiers: (read<ServiceTier[]>(tr) ?? []).filter((x) => allowed.includes(x.hours)),
  };
}

/** The dream of a refunded order and the text services of other interpreters (suggest_mofasers order). Throws on a failed read. */
export async function loadReassign(orderId: string): Promise<ReassignData> {
  const [pr, su] = await Promise.all([
    supabase.from("orders").select("dream_text, mofaser_id, is_anonymous").eq("id", orderId).maybeSingle(),
    supabase.rpc("suggest_mofasers", { lim: 10 }),
  ]);
  const prev = read<{ dream_text: string; mofaser_id: string; is_anonymous: boolean }>(pr);
  if (!prev) throw new Error("order not found");
  const ids = (read<{ id: string }[]>(su) ?? []).map((r) => r.id).filter((id) => id !== prev.mofaser_id);
  const candidates = ids.length
    ? read<Candidate[]>(await supabase.from("services").select(SERVICE_COLS)
        .in("mofaser_id", ids).eq("active", true).eq("kind", "text").order("price_cents")) ?? []
    : [];
  candidates.sort((a, b) => ids.indexOf(a.mofaser_id) - ids.indexOf(b.mofaser_id));
  return { dream: prev.dream_text, anonymous: prev.is_anonymous, candidates };
}
