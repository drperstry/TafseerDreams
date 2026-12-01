import Constants from "expo-constants";

export const APP_NAME = (Constants.expoConfig?.name as string | undefined) ?? "Tafseer";
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const STRIPE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";
export const APPLE_MERCHANT_ID = process.env.EXPO_PUBLIC_APPLE_MERCHANT_ID ?? "merchant.app.tafseer";
export const EAS_PROJECT_ID = (Constants.expoConfig?.extra as any)?.eas?.projectId as string | undefined;
export const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? "";
