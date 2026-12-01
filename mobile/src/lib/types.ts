export type Role = "user" | "mofaser" | "admin";
export type ServiceKind = "text" | "voice_note" | "voice_call";
export type OrderStatus =
  | "pending_payment" | "paid" | "in_progress" | "answered" | "completed"
  | "cancelled" | "expired" | "refund_pending" | "refunded";

export interface Profile {
  id: string;
  role: Role;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  specialties: string[];
  languages: string[];
  is_available: boolean;
  is_verified: boolean;
  is_suspended: boolean;
  rating_avg: number;
  rating_count: number;
  followers_count: number;
  completed_orders: number;
  avg_response_minutes: number | null;
  locale: string;
  years_experience: number | null;
  contact_hours: string | null;
  daily_free_quota: number | null;
  fulfilled_count: number;
  profile_views: number;
  /** interpreter consents to dreamers publishing their interpretations in the public feed */
  allow_public_feed: boolean;
  /** set once by accept_terms(): the user confirmed 18+ and the Terms (needed before the first order) */
  terms_accepted_at: string | null;
}

/**
 * Columns clients may read (stripe_account_id and commission_override are not
 * granted to clients; see migration 20261201000020). Never select "*" from profiles.
 */
export const PROFILE_COLUMNS =
  "id, role, display_name, avatar_url, bio, specialties, languages, is_available, is_verified, is_suspended, " +
  "rating_avg, rating_count, followers_count, completed_orders, avg_response_minutes, locale, " +
  "years_experience, contact_hours, daily_free_quota, fulfilled_count, profile_views, allow_public_feed, terms_accepted_at";

export interface Service {
  id: string;
  mofaser_id: string;
  kind: ServiceKind;
  title: string;
  description: string | null;
  price_cents: number;
  sla_hours: number;
  call_minutes: number | null;
  is_express: boolean;
  /** >1 = prepaid bundle of this many interpretations */
  bundle_size: number;
  active: boolean;
}

/** Optional speed tier of a paid single text service (service_tiers). */
export interface ServiceTier {
  service_id: string;
  hours: number;
  price_cents: number;
  active: boolean;
}

export interface Order {
  id: string;
  user_id: string;
  mofaser_id: string;
  service_id: string;
  service_kind: ServiceKind;
  status: OrderStatus;
  dream_text: string;
  price_cents: number;
  currency: string;
  commission_cents: number;
  mofaser_earnings_cents: number;
  conversation_id: string | null;
  due_at: string | null;
  /** chosen speed tier (hours), null = the service's standard SLA */
  tier_hours: number | null;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  kind: "text" | "voice" | "system";
  body: string | null;
  audio_path: string | null;
  audio_seconds: number | null;
  created_at: string;
}

export interface ConversationRow {
  id: string;
  kind: "consultation" | "admin_mofaser" | "support";
  subject: string | null;
  is_open: boolean;
  last_message_at: string;
  last_message_preview: string | null;
  unread: number;
  other_name: string | null;
  other_avatar: string | null;
  other_id: string | null;
  order_id: string | null;
  /** I blocked the other member (preview hidden) */
  blocked?: boolean;
}

export interface AppSettings {
  app_name: string;
  commission_percent: number;
  currency: string;
  min_price_cents: number;
  max_offers_per_day: number;
  default_sla_hours: number;
  audio_retention_days: number;
  support_email: string | null;
}
