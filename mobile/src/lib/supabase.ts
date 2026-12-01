import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

// Session tokens live in the Keychain / Keystore. SecureStore values are capped
// (~2KB) so we fall back to AsyncStorage for oversized payloads.
const secureStorage = {
  async getItem(key: string) {
    const v = await SecureStore.getItemAsync(key);
    return v ?? AsyncStorage.getItem(key);
  },
  async setItem(key: string, value: string) {
    if (value.length < 2000) {
      await SecureStore.setItemAsync(key, value);
      await AsyncStorage.removeItem(key);
    } else {
      await AsyncStorage.setItem(key, value);
      // Drop the older small session, or getItem would keep returning it (stale refresh token).
      await SecureStore.deleteItemAsync(key);
    }
  },
  async removeItem(key: string) {
    await SecureStore.deleteItemAsync(key);
    await AsyncStorage.removeItem(key);
  },
};

// Web static rendering (Node, at build time) has no window/localStorage: no session there.
const isServer = Platform.OS === "web" && typeof window === "undefined";

export const supabase = createClient(SUPABASE_URL || "http://localhost:54321", SUPABASE_ANON_KEY || "anon", {
  auth: {
    storage: Platform.OS === "web" ? AsyncStorage : secureStorage,
    autoRefreshToken: !isServer,
    persistSession: !isServer,
    // Web: Google sign-in returns the session in the URL.
    detectSessionInUrl: Platform.OS === "web",
  },
});

// Only refresh tokens while foregrounded (saves battery + auth requests).
if (!isServer) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Call an Edge Function and surface its `{error}` message. */
export async function callFn<T = any>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = error.message;
    try {
      const ctx = (error as any).context;
      if (ctx?.json) message = (await ctx.json()).error ?? message;
    } catch {}
    throw new Error(message);
  }
  return data as T;
}
