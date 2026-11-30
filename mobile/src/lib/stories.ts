/** Columns clients may read (the dreamer's id is not readable by design). */
export const STORY_COLS =
  "id, order_id, mofaser_id, dream_text, interpretation, fulfillment, status, reads_count, favorites_count, created_at, published_at, " +
  "mofaser:profiles!fulfilled_stories_mofaser_id_fkey(id, display_name, avatar_url, is_verified)";

export interface Story {
  id: string;
  order_id: string;
  mofaser_id: string;
  dream_text: string;
  interpretation: string | null;
  fulfillment: string;
  status: "pending" | "approved" | "rejected";
  reads_count: number;
  favorites_count: number;
  created_at: string;
  published_at: string | null;
  mofaser: { id: string; display_name: string; avatar_url: string | null; is_verified: boolean } | null;
}
