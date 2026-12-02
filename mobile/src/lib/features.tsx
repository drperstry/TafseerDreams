import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { supabase } from "./supabase";

/** Admin feature switches (app_settings.feature_*). SQL enforces them; the app only hides what is off. */
export const FEATURE_KEYS = [
  "new_orders", "text_orders", "voice_calls", "express", "offers",
  "follows", "reviews", "mofaser_applications", "support_tickets", "passkeys", "google_signin",
  "phone_signin", "bank_transfer", "complaints", "fulfilled_stories", "bundles", "ai_summary", "symbols", "public_feed", "speed_tiers",
  "mada", "apple_signin", "call_recording",
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type Features = Record<FeatureKey, boolean>;

// Until the row loads: everything on except switches that default to off in SQL (ai_summary, mada).
const allOn = { ...Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])), ai_summary: false, mada: false } as Features;

/** Turn an app_settings row into feature switches; missing columns count as on. */
export function featuresFromSettings(row: Record<string, unknown> | null | undefined): Features {
  return Object.fromEntries(FEATURE_KEYS.map((k) => [k, row?.[`feature_${k}`] !== false])) as Features;
}

const Ctx = createContext<{ features: Features; refresh: () => Promise<void> }>({ features: allOn, refresh: async () => {} });

export function FeaturesProvider({ children }: { children: ReactNode }) {
  const [features, setFeatures] = useState<Features>(allOn);
  const refresh = useCallback(async () => {
    const { data } = await supabase.from("app_settings").select(FEATURE_KEYS.map((k) => `feature_${k}`).join(",")).eq("id", 1).maybeSingle();
    if (data) setFeatures(featuresFromSettings(data as unknown as Record<string, unknown>));
  }, []);
  // Loaded once and on app foreground — no polling.
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refresh(); });
    return () => sub.remove();
  }, [refresh]);
  return <Ctx.Provider value={{ features, refresh }}>{children}</Ctx.Provider>;
}

export const useFeatures = () => useContext(Ctx);
