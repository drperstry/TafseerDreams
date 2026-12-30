import { callSlotErrorKey } from "./call-slot-errors";
import type { TKey } from "./i18n";

/** Refusals of the SQL functions, triggers and Edge Functions and sign-in service behind the user, interpreter and admin screens. */
const ERRORS: [message: string, key: TKey][] = [
  // Orders and payments
  ["free_quota_reached", "freeQuotaReached"],
  ["no_bundle_credit", "noBundleCredit"],
  ["tier_unavailable", "tierUnavailable"],
  ["offer_unavailable", "errOfferUnavailable"],
  ["offer_not_checked", "errOfferNotChecked"],
  ["mada_unavailable", "madaUnavailable"],
  ["payment_not_started", "errPaymentNotStarted"],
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
  // Calls
  ["conversation closed", "errChatClosed"],
  ["voice calls are not part of this service", "errNoCalls"],
  ["order not active", "errOrderChanged"],
  ["call time used up", "errCallTimeUsed"],
  // Support and complaints
  ["too_many_open_tickets", "tooManyOpenTickets"],
  ["too_many_messages", "tooManyComplaintMessages"],
  ["too many open complaints", "errTooManyComplaints"],
  ["subject and details required", "complaintRequired"],
  // Stories and feed
  ["mark the dream as fulfilled first", "errFulfillFirst"],
  ["interpreter_opted_out", "feedOptedOut"],
  ["no_interpretation", "feedNoInterpretation"],
  ["order_not_answered", "feedNotAnswered"],
  // Interpreter application
  ['unique constraint "one_pending_application"', "errPendingApplication"],
  // Admin screens
  ["application not found", "errApplicationDone"],
  ["cannot demote yourself", "errDemoteSelf"],
  ["order is not waiting for an answer", "errOrderChanged"],
  ["only answered orders can be completed", "errOrderChanged"],
  ["only unpaid orders can be cancelled here", "errOrderChanged"],
  ["not a pending bank transfer", "errOrderChanged"],
  ["nothing to refund for this order", "errOrderChanged"],
  ["order has an open card checkout", "errOpenCheckout"],
  ["order was cancelled before the transfer was confirmed", "errTransferCancelled"],
  ["hours must be between 1 and 168", "errInvalidInput"],
  ["title and message required", "errInvalidInput"],
  ["only admins and mofasers", "errNotAllowed"],
  ["not allowed to change protected profile fields", "errNotAllowed"],
  // Sign-in: Supabase Auth, then the passkey function
  ["Token has expired or is invalid", "errCode"],
  ["you can only request this after", "errTooManyTries"],
  ["rate limit", "errTooManyTries"],
  ["Error sending", "errCodeNotSent"],
  ["Unable to validate email address", "errInvalidInput"],
  ["User is banned", "errSuspended"],
  ["unknown passkey", "errPasskey"],
  ["verification failed", "errPasskey"],
  ["challenge mismatch", "errPasskey"],
  ["challenge expired", "errPasskey"],
  // Account
  ["finish or cancel active orders first", "errActiveOrders"],
  ["account suspended", "errSuspended"],
  ["auth required", "errSignIn"],
  ["sign in required", "errSignIn"],
  ["missing token", "errSignIn"],
  ["invalid token", "errSignIn"],
  ["admins only", "errNotAllowed"],
  ["admin only", "errNotAllowed"],
  // Raised by Postgres itself
  ["violates check constraint", "errInvalidInput"],
  ["violates not-null constraint", "errInvalidInput"],
  ["out of range for type", "errInvalidInput"],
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
