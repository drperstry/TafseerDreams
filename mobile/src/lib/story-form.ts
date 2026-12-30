import { read } from "./read";
import { supabase } from "./supabase";

export type StoryForm = { dream: string; interpretation: string; fulfillment: string };

/**
 * What the "share your story" form starts with: the story already shared for this order, else the order's dream.
 * Throws when either could not be read: sending replaces the shared story, so the form must never open empty by mistake.
 */
export async function loadStoryForm(orderId: string): Promise<StoryForm> {
  const story = read<{ dream_text: string; interpretation: string | null; fulfillment: string }>(
    await supabase.from("fulfilled_stories").select("dream_text, interpretation, fulfillment").eq("order_id", orderId).maybeSingle());
  if (story) return { dream: story.dream_text, interpretation: story.interpretation ?? "", fulfillment: story.fulfillment };
  const order = read<{ dream_text: string | null }>(
    await supabase.from("orders").select("dream_text").eq("id", orderId).maybeSingle());
  if (!order) throw new Error("order not found");
  return { dream: order.dream_text ?? "", interpretation: "", fulfillment: "" };
}
