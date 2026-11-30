import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { dueDate } from "./pricing.ts";

/**
 * Called once payment is confirmed (Stripe webhook) or immediately for free
 * services. Idempotent: does nothing if the order is already active.
 */
export async function activateOrder(db: SupabaseClient, orderId: string): Promise<void> {
  const { data: order } = await db.from("orders").select("*, services(title, sla_hours)").eq("id", orderId).single();
  if (!order || order.status !== "pending_payment") return;

  const { data: conv, error } = await db.from("conversations")
    .insert({ kind: "consultation", subject: order.services?.title ?? "تفسير رؤيا", created_by: order.user_id })
    .select("id").single();
  if (error) throw error;

  await db.from("conversation_members").insert([
    { conversation_id: conv.id, user_id: order.user_id },
    { conversation_id: conv.id, user_id: order.mofaser_id },
  ]);

  const now = new Date();
  const { data: updated } = await db.from("orders").update({
    status: "paid",
    paid_at: now.toISOString(),
    due_at: dueDate(now, order.services?.sla_hours ?? 24).toISOString(),
    conversation_id: conv.id,
  }).eq("id", orderId).eq("status", "pending_payment").select("id");
  if (!updated?.length) return; // raced with another webhook delivery

  const ctx = order.dreamer_context ?? {};
  const ctxLines = Object.entries(ctx).filter(([, v]) => v).map(([k, v]) => `• ${k}: ${v}`).join("\n");
  await db.from("messages").insert({
    conversation_id: conv.id,
    sender_id: order.user_id,
    kind: "system",
    body: `🌙 الرؤيا:\n${order.dream_text}${ctxLines ? `\n\n${ctxLines}` : ""}`,
  });

  if (order.price_cents > 0) {
    await db.from("ledger_entries").insert([
      { order_id: orderId, mofaser_id: order.mofaser_id, kind: "earning", amount_cents: order.mofaser_earnings_cents, currency: order.currency },
      { order_id: orderId, mofaser_id: null, kind: "commission", amount_cents: order.commission_cents, currency: order.currency },
    ]);
  }

  await db.from("notifications").insert({
    user_id: order.mofaser_id,
    title: "طلب تفسير جديد",
    body: order.services?.title ?? "",
    data: { type: "order", order_id: orderId, conversation_id: conv.id },
  });
}
