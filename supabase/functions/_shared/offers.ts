import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

/**
 * Discount of the offer a dreamer checks out with (null = the offer has none).
 * Refuses before any order exists when the discount they were shown can't be given, so
 * they are never charged the full price without being told: "offer_unavailable" when it
 * expired, was removed or is for something else, "offer_not_checked" on a database error.
 */
export async function offerDiscount(
  db: SupabaseClient,
  offerId: string,
  mofaserId: string,
  serviceId: string,
): Promise<number | null> {
  const { data: offer, error } = await db.from("offers").select("discount_percent, expires_at, service_id")
    .eq("id", offerId).eq("mofaser_id", mofaserId).maybeSingle();
  if (error) {
    console.error(`offer ${offerId} could not be read:`, error);
    throw new HttpError(503, "offer_not_checked");
  }
  const expired = offer?.expires_at && new Date(offer.expires_at) <= new Date();
  if (!offer || expired || (offer.service_id && offer.service_id !== serviceId)) throw new HttpError(409, "offer_unavailable");
  return offer.discount_percent;
}
