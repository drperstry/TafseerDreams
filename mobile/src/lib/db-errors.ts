import { callSlotErrorKey } from "./call-slot-errors";
import type { TKey } from "./i18n";

/** Refusals of the SQL functions, triggers and Edge Functions behind the order, chat, services, reviews, offers and profile screens. */
const ERRORS: [message: string, key: TKey][] = [
  // Orders and payments
  ["free_quota_reached", "freeQuotaReached"],
  ["no_bundle_credit", "noBundleCredit"],
  ["tier_unavailable", "tierUnavailable"],
  ["mada_unavailable", "madaUnavailable"],
  ["terms_not_accepted", "termsRequired"],
  ["service unavailable", "errServiceUnavailable"],
  ["mofaser is not accepting requests now", "errNotAccepting"],
  ["cannot order your own service", "errOwnService"],
  ["order not found", "errOrderNotFound"],
  ["cannot mark answered", "errOrderChanged"],
  ["cannot complete", "errOrderChanged"],
  ["cannot mark this order", "errOrderChanged"],
  ["cannot submit transfer for this order", "errOrderChanged"],
  ["sender name required", "bankSenderName"],
  // Chat
  ["followup_limit_reached", "followupLimitReached"],
  ["user_blocked", "userBlockedError"],
  ["conversation is closed", "errChatClosed"],
  ["cannot block support", "errBlockSupport"],
  // Services
  ["only active mofasers can offer services", "errMofaserOnly"],
  ["price below platform minimum", "errPriceMin"],
  ["speed tiers are only for paid single text services", "errTierService"],
  ["tier hours not allowed", "errTierHours"],
  // Reviews
  ["can only review your own answered orders", "errReviewOrder"],
  ['unique constraint "reviews_pkey"', "errReviewExists"],
  // Offers
  ["daily offer limit", "offerLimitReached"],
  ["daily_offer_limit", "offerLimitReached"],
  ["mofasers only", "errMofaserOnly"],
  // Account
  ["finish or cancel active orders first", "errActiveOrders"],
  ["account suspended", "errSuspended"],
  ["auth required", "errSignIn"],
  ["missing token", "errSignIn"],
  ["invalid token", "errSignIn"],
  // Raised by Postgres itself
  ["violates check constraint", "errInvalidInput"],
  ["violates row-level security policy", "errNotAllowed"],
];

/** No answer from the server: React Native, Chrome, Safari, Firefox, then supabase-js for Edge Functions. */
const NETWORK = /network request failed|failed to fetch|load failed|networkerror|failed to send a request/i;

/** The text to show for a failed action. Unknown errors get a general text, never the raw message. */
export function dbErrorKey(message: string | null | undefined): TKey {
  const m = message ?? "";
  return ERRORS.find(([part]) => m.includes(part))?.[1]
    ?? callSlotErrorKey(m)
    ?? (NETWORK.test(m) ? "networkError" : "errGeneral");
}
