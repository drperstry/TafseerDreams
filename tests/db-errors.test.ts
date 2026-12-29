import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dbErrorKey } from "../mobile/src/lib/db-errors";

const dir = new URL("../supabase/migrations/", import.meta.url);
const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
const fns = ["payments", "push", "account", "calls", "passkey"].map((f) =>
  readFileSync(new URL(`../supabase/functions/${f}/index.ts`, import.meta.url), "utf8")).join("\n");

describe("dbErrorKey", () => {
  // The text must still match what the server really raises, and must not fall back to the general one.
  it.each([
    ["conversation is closed", "errChatClosed"],
    ["followup_limit_reached", "followupLimitReached"],
    ["user_blocked", "userBlockedError"],
    ["cannot block support", "errBlockSupport"],
    ["cannot mark answered", "errOrderChanged"],
    ["cannot complete", "errOrderChanged"],
    ["cannot mark this order", "errOrderChanged"],
    ["cannot submit transfer for this order", "errOrderChanged"],
    ["sender name required", "bankSenderName"],
    ["only active mofasers can offer services", "errMofaserOnly"],
    ["price below platform minimum", "errPriceMin"],
    ["speed tiers are only for paid single text services", "errTierService"],
    ["tier hours not allowed", "errTierHours"],
    ["can only review your own answered orders", "errReviewOrder"],
    ["slot not available", "slotErrTaken"],
    ["too_many_open_tickets", "tooManyOpenTickets"],
    ["too_many_messages", "tooManyComplaintMessages"],
    ["too many open complaints", "errTooManyComplaints"],
    ["subject and details required", "complaintRequired"],
    ["mark the dream as fulfilled first", "errFulfillFirst"],
    ["interpreter_opted_out", "feedOptedOut"],
    ["no_interpretation", "feedNoInterpretation"],
    ["order_not_answered", "feedNotAnswered"],
    ["sign in required", "errSignIn"],
    ["admins only", "errNotAllowed"],
    ["admin only", "errNotAllowed"],
    ["application not found", "errApplicationDone"],
    ["cannot demote yourself", "errDemoteSelf"],
    ["order is not waiting for an answer", "errOrderChanged"],
    ["only answered orders can be completed", "errOrderChanged"],
    ["only unpaid orders can be cancelled here", "errOrderChanged"],
    ["order has an open card checkout; it is cancelled automatically", "errOpenCheckout"],
    ["hours must be between 1 and 168", "errInvalidInput"],
    ["title and message required", "errInvalidInput"],
    ["only admins and mofasers", "errNotAllowed"],
    ["not allowed to change protected profile fields", "errNotAllowed"],
  ])("translates the SQL refusal %s", (message, key) => {
    expect(sql).toContain(`raise exception '${message}'`);
    expect(dbErrorKey(message)).toBe(key);
  });

  it.each([
    ["terms_not_accepted", "termsRequired"],
    ["service unavailable", "errServiceUnavailable"],
    ["mofaser is not accepting requests now", "errNotAccepting"],
    ["cannot order your own service", "errOwnService"],
    ["no_bundle_credit", "noBundleCredit"],
    ["free_quota_reached", "freeQuotaReached"],
    ["tier_unavailable", "tierUnavailable"],
    ["daily offer limit reached", "offerLimitReached"],
    ["finish or cancel active orders first", "errActiveOrders"],
    ["conversation closed", "errChatClosed"],
    ["voice calls are not part of this service", "errNoCalls"],
    ["order not active", "errOrderChanged"],
    ["call time used up", "errCallTimeUsed"],
    ["not a pending bank transfer", "errOrderChanged"],
    ["nothing to refund for this order", "errOrderChanged"],
    ["order was cancelled before the transfer was confirmed; refund it by hand", "errTransferCancelled"],
    ["unknown passkey", "errPasskey"],
    ["verification failed", "errPasskey"],
    ["challenge mismatch", "errPasskey"],
    ["challenge expired", "errPasskey"],
  ])("translates the Edge Function refusal %s", (message, key) => {
    expect(fns).toContain(`"${message}"`);
    expect(dbErrorKey(message)).toBe(key);
  });

  it("covers switches, Postgres errors and lost connections", () => {
    expect(dbErrorKey("feature disabled: offers")).toBe("featureOff");
    expect(dbErrorKey('duplicate key value violates unique constraint "reviews_pkey"')).toBe("errReviewExists");
    expect(dbErrorKey('new row for relation "reviews" violates check constraint "reviews_reply_len"')).toBe("errInvalidInput");
    expect(dbErrorKey('null value in column "min_price_cents" of relation "app_settings" violates not-null constraint')).toBe("errInvalidInput");
    expect(dbErrorKey('value "99999999999" is out of range for type integer')).toBe("errInvalidInput");
    expect(dbErrorKey('new row violates row-level security policy for table "messages"')).toBe("errNotAllowed");
    expect(dbErrorKey("TypeError: Network request failed")).toBe("networkError");
    expect(dbErrorKey("Failed to send a request to the Edge Function")).toBe("networkError");
  });

  it("covers a second application while one is pending", () => {
    expect(sql).toContain("create unique index one_pending_application");
    expect(dbErrorKey('duplicate key value violates unique constraint "one_pending_application"')).toBe("errPendingApplication");
  });

  it.each([
    ["Token has expired or is invalid", "errCode"],
    ["For security purposes, you can only request this after 42 seconds.", "errTooManyTries"],
    ["email rate limit exceeded", "errTooManyTries"],
    ["Error sending magic link email", "errCodeNotSent"],
    ["Unable to validate email address: invalid format", "errInvalidInput"],
    ["User is banned", "errSuspended"],
  ])("translates the sign-in service message %s", (message, key) => {
    expect(dbErrorKey(message)).toBe(key);
  });

  it("never lets an unknown message through", () => {
    expect(dbErrorKey('column "x" does not exist')).toBe("errGeneral");
    expect(dbErrorKey(undefined)).toBe("errGeneral");
  });
});
