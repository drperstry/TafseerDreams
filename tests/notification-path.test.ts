import { describe, expect, it } from "vitest";
import { notificationPath as appPath } from "../mobile/src/lib/notification-path";
import { notificationPath as pushPath } from "../supabase/functions/_shared/notification-path";

const cases: Record<string, unknown>[] = [
  { type: "message", conversation_id: "c1" },
  { type: "call", conversation_id: "c1" },
  { type: "order", conversation_id: "c1" },
  { type: "order" },
  { type: "offer", mofaser_id: "m1", offer_id: "o1" },
  { type: "story", story_id: "s1" },
  { type: "complaint", complaint_id: "k1" },
  { type: "bank_transfer" },
  { type: "report", report_id: "r1" },
  { type: "reassign", order_id: "o1" },
  { type: "broadcast" },
  {},
];

describe("notificationPath (web push url)", () => {
  it("server copy matches the app routing", () => {
    for (const d of cases) expect(pushPath(d)).toBe(appPath(d));
    expect(pushPath(null)).toBe("/notifications");
  });
  it("routes chats and falls back to the inbox", () => {
    expect(pushPath({ type: "message", conversation_id: "c1" })).toBe("/chat/c1");
    expect(pushPath({ type: "order" })).toBe("/orders");
    expect(pushPath({ type: "reassign", order_id: "o1" })).toBe("/order/new?reassign=o1");
    expect(pushPath({ type: "broadcast" })).toBe("/notifications");
  });
});
