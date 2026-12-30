import { read } from "./read";
import { supabase } from "./supabase";
import type { Message } from "./types";

export const PAGE = 40;

export type ChatInfo = {
  conv: { kind: string; is_open: boolean; subject: string | null } | null;
  order: any;
  member: { id: string; name: string | null; role: string } | null;
  /** The other member can be reported or blocked (not support, not an admin). */
  canBlock: boolean;
  blockedByMe: boolean;
};

/** One page of messages, newest first. Throws when it could not be read, so it is never taken for "no messages". */
export async function loadMessages(conversationId: string, before?: string): Promise<{ rows: Message[]; hasMore: boolean }> {
  let q = supabase.from("messages").select("*").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(PAGE);
  if (before) q = q.lt("created_at", before);
  const rows = read<Message[]>(await q) ?? [];
  return { rows, hasMore: rows.length === PAGE };
}

/** Adds a page to the messages on screen (newest first), keeping those that arrived while it was loading. */
export function mergeMessages(shown: Message[], rows: Message[], conversationId: string): Message[] {
  const loaded = new Set(rows.map((r) => r.id));
  return [...shown.filter((m) => m.conversation_id === conversationId && !loaded.has(m.id)), ...rows]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/**
 * The conversation, its order and the other member. Throws when any part could not be read: without the order,
 * an anonymous dreamer would be shown by name; without the block, hidden messages would be shown.
 */
export async function loadChatInfo(conversationId: string, meId: string): Promise<ChatInfo> {
  const [cv, ord, members] = await Promise.all([
    supabase.from("conversations").select("kind, is_open, subject").eq("id", conversationId).maybeSingle(),
    supabase.from("orders").select("id, status, service_kind, tier_hours, user_id, mofaser_id, is_anonymous, followups_used, ai_summary_opt_in, ai_summary, services(max_followups), call_slots(starts_at), public_dreams(id, status)").eq("conversation_id", conversationId).maybeSingle(),
    supabase.from("conversation_members").select("user_id, profiles(display_name, role)").eq("conversation_id", conversationId).neq("user_id", meId),
  ]);
  const conv = read<NonNullable<ChatInfo["conv"]>>(cv);
  const order = read<any>(ord);
  const row = read<{ user_id: string; profiles: { display_name: string | null; role: string } | null }[]>(members)?.[0];
  const member = row ? { id: row.user_id, name: row.profiles?.display_name ?? null, role: row.profiles?.role ?? "user" } : null;
  const canBlock = !!conv && conv.kind !== "support" && !!member && member.role !== "admin";
  let blockedByMe = false;
  if (canBlock) {
    const block = await supabase.from("user_blocks").select("blocked_id").eq("blocker_id", meId).eq("blocked_id", member.id).maybeSingle();
    blockedByMe = !!read<{ blocked_id: string }>(block);
  }
  return { conv, order, member, canBlock, blockedByMe };
}
