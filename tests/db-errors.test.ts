import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dbErrorKey } from "../mobile/src/lib/db-errors";

const dir = new URL("../supabase/migrations/", import.meta.url);
const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
const fns = ["payments", "push", "account"].map((f) =>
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
  ])("translates the Edge Function refusal %s", (message, key) => {
    expect(fns).toContain(`"${message}"`);
    expect(dbErrorKey(message)).toBe(key);
  });

  it("covers switches, Postgres errors and lost connections", () => {
    expect(dbErrorKey("feature disabled: offers")).toBe("featureOff");
    expect(dbErrorKey('duplicate key value violates unique constraint "reviews_pkey"')).toBe("errReviewExists");
    expect(dbErrorKey('new row for relation "reviews" violates check constraint "reviews_reply_len"')).toBe("errInvalidInput");
    expect(dbErrorKey('new row violates row-level security policy for table "messages"')).toBe("errNotAllowed");
    expect(dbErrorKey("TypeError: Network request failed")).toBe("networkError");
    expect(dbErrorKey("Failed to send a request to the Edge Function")).toBe("networkError");
  });

  it("never lets an unknown message through", () => {
    expect(dbErrorKey('column "x" does not exist')).toBe("errGeneral");
    expect(dbErrorKey(undefined)).toBe("errGeneral");
  });
});
