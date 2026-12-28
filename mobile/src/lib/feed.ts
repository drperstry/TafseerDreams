import { Alert } from "react-native";
import { dbErrorKey } from "./db-errors";
import { t } from "./i18n";
import { supabase } from "./supabase";

/** Columns clients may read (the dreamer's id is not readable by design). */
export const FEED_COLS =
  "id, order_id, mofaser_id, dream_text, interpretation, status, created_at, published_at, " +
  "mofaser:profiles!public_dreams_mofaser_id_fkey(id, display_name, avatar_url, is_verified)";

export const FEED_PAGE = 20;

export interface FeedPost {
  id: string;
  order_id: string;
  mofaser_id: string;
  dream_text: string;
  interpretation: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  published_at: string | null;
  mofaser: { id: string; display_name: string; avatar_url: string | null; is_verified: boolean } | null;
}

/**
 * Ask the dreamer to confirm, then publish an anonymous snapshot of the order's
 * dream + the interpreter's reply (SQL takes the snapshot and masks contact info).
 */
export function shareToFeed(orderId: string, onDone?: (postId: string) => void) {
  Alert.alert(t("feedShare"), t("feedShareConfirm"), [
    { text: t("cancel"), style: "cancel" },
    { text: t("feedShare"), onPress: async () => {
      const { data, error } = await supabase.rpc("share_to_public_feed", { oid: orderId });
      if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
      Alert.alert(t("feedShared"));
      onDone?.(data as string);
    } },
  ]);
}
