import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { dbErrorKey } from "./db-errors";
import type { TKey } from "./i18n";
import { supabase } from "./supabase";

/** Admin feature switches (app_settings.feature_*). SQL enforces them; the app only hides what is off. */
export const FEATURE_KEYS = [
  "new_orders", "text_orders", "voice_calls", "express", "offers",
  "follows", "reviews", "mofaser_applications", "support_tickets", "passkeys", "google_signin",
  "phone_signin", "bank_transfer", "complaints", "fulfilled_stories", "bundles", "ai_summary", "symbols", "public_feed", "speed_tiers",
  "mada", "apple_signin",
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type Features = Record<FeatureKey, boolean>;

// Until the row loads: everything on except switches that default to off in SQL (ai_summary, mada).
const allOn = { ...Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])), ai_summary: false, mada: false } as Features;

/** Turn an app_settings row into feature switches; missing columns count as on. */
export function featuresFromSettings(row: Record<string, unknown> | null | undefined): Features {
  return Object.fromEntries(FEATURE_KEYS.map((k) => [k, row?.[`feature_${k}`] !== false])) as Features;
}

const Ctx = createContext<{ features: Features; loaded: boolean; refresh: () => Promise<TKey | null> }>({ features: allOn, loaded: false, refresh: async () => null });

export function FeaturesProvider({ children }: { children: ReactNode }) {
  const [features, setFeatures] = useState<Features>(allOn);
  const [loaded, setLoaded] = useState(false); // false = still the defaults above
  /** Reads the switches again; returns the text to show when that failed (the last known ones stay). */
  const refresh = useCallback(async () => {
    const { data, error } = await supabase.from("app_settings").select(FEATURE_KEYS.map((k) => `feature_${k}`).join(",")).eq("id", 1).maybeSingle();
    if (error) return dbErrorKey(error.message);
    if (!data) return "errGeneral";
    setFeatures(featuresFromSettings(data as unknown as Record<string, unknown>));
    setLoaded(true);
    return null;
  }, []);
  // Loaded once and on app foreground — no polling.
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refresh(); });
    return () => sub.remove();
  }, [refresh]);
  return <Ctx.Provider value={{ features, loaded, refresh }}>{children}</Ctx.Provider>;
}

export const useFeatures = () => useContext(Ctx);
