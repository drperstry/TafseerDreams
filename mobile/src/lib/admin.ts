import type { FeatureKey } from "./features";
import type { TKey } from "./i18n";

/** Request (order) lists on the admin screens: one tab per status group. */
export const REQUEST_TABS = [
  { key: "all", label: "reqTabAll", statuses: null },
  { key: "pending_payment", label: "status_pending_payment", statuses: ["pending_payment"] },
  { key: "bank_waiting", label: "reqBankWaiting", statuses: null, bankWaiting: true },
  { key: "paid", label: "status_paid", statuses: ["paid"] },
  { key: "in_progress", label: "status_in_progress", statuses: ["in_progress"] },
  { key: "overdue", label: "reqTabOverdue", statuses: null, overdue: true },
  { key: "answered", label: "status_answered", statuses: ["answered"] },
  { key: "completed", label: "status_completed", statuses: ["completed"] },
  { key: "refunds", label: "reqTabRefunds", statuses: ["refund_pending", "refunded"] },
  { key: "cancelled", label: "reqTabCancelled", statuses: ["cancelled", "expired"] },
] as const satisfies readonly { key: string; label: TKey; statuses: readonly string[] | null; overdue?: boolean; bankWaiting?: boolean }[];

export type RequestTabKey = (typeof REQUEST_TABS)[number]["key"];

/** Count for a tab from admin_order_counts(). */
export function tabCount(tab: (typeof REQUEST_TABS)[number], counts: Record<string, number>): number {
  if (tab.key === "all") return counts.total ?? 0;
  if (tab.key === "overdue") return counts.overdue ?? 0;
  if (tab.key === "bank_waiting") return counts.bank_waiting ?? 0;
  return (tab.statuses ?? []).reduce((n, s) => n + (counts[s] ?? 0), 0);
}

export type RequestRow = {
  id: string; status: string; created_at: string; paid_at: string | null; due_at: string | null; answered_at: string | null;
  price_cents: number; currency: string; payment_method: string | null; service_kind: string; tier_hours: number | null;
  service_title: string | null; dreamer_name: string | null; interpreter_name: string | null; conversation_id: string | null;
  bank_submitted_at: string | null; is_overdue: boolean;
};

export const STATUS_TONE: Record<string, "muted" | "success" | "danger" | "accent"> = {
  pending_payment: "muted", paid: "accent", in_progress: "accent", answered: "success", completed: "success",
  cancelled: "muted", expired: "muted", refund_pending: "danger", refunded: "danger",
};

/** Feature switches grouped for the admin Features screen. Every FeatureKey appears once. */
export const FEATURE_GROUPS: { title: TKey; hint: TKey; keys: FeatureKey[] }[] = [
  { title: "featGroupOrders", hint: "featGroupOrdersHint", keys: ["new_orders", "text_orders", "voice_calls", "express", "speed_tiers", "bundles", "ai_summary"] },
  { title: "featGroupPayments", hint: "featGroupPaymentsHint", keys: ["bank_transfer", "mada"] },
  { title: "featGroupSignin", hint: "featGroupSigninHint", keys: ["phone_signin", "google_signin", "apple_signin", "passkeys"] },
  { title: "featGroupCommunity", hint: "featGroupCommunityHint", keys: ["offers", "follows", "reviews", "fulfilled_stories", "public_feed", "symbols", "mofaser_applications"] },
  { title: "featGroupSupport", hint: "featGroupSupportHint", keys: ["support_tickets", "complaints"] },
];

/** Switching these off affects every user at once: ask before. */
export const CRITICAL_FEATURES: FeatureKey[] = ["new_orders", "text_orders", "voice_calls", "phone_signin"];

export const AUDIT_LABEL: Record<string, TKey> = {
  "settings.update": "auditSettings",
  "user.update": "auditUser",
  "order.extend_deadline": "auditExtend",
  "order.mark_completed": "auditCompleted",
  "order.cancel_unpaid": "auditCancelUnpaid",
  "order.refund": "auditRefund",
  "order.bank_confirm": "auditBankConfirm",
  "order.bank_reject": "auditBankReject",
};
