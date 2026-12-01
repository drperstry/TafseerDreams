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
  commission_override: number | null;
  stripe_account_id: string | null;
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
}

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
