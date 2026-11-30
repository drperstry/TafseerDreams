import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

/** In-app text size (Settings → Text size). Saved on the device; on top of the OS text size. */
export const FONT_SCALES = { small: 0.9, normal: 1, large: 1.15, xlarge: 1.3 } as const;
export type FontScaleKey = keyof typeof FONT_SCALES;

const KEY = "tafseer.fontScale";
let current: FontScaleKey = "normal";
const listeners = new Set<() => void>();

export async function initFontScale(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved && saved in FONT_SCALES) current = saved as FontScaleKey;
  } catch {}
}

export async function setFontScale(k: FontScaleKey): Promise<void> {
  current = k;
  listeners.forEach((l) => l());
  try { await AsyncStorage.setItem(KEY, k); } catch {}
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useFontScaleKey(): FontScaleKey {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

/** Multiplier for font sizes; components re-render when the user changes it. */
export function useFontScale(): number {
  return FONT_SCALES[useFontScaleKey()];
}
