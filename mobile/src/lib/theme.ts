import { useColorScheme } from "react-native";
import { useHydrated } from "./hydrated";

// Brand palette of the «رموز الرؤى» mark (assets/brand/mark.svg): teal and steel blue.
// Calm and neutral (works for women and men alike), modern and clean.
const light = {
  bg: "#F4F8FA",
  card: "#FFFFFF",
  text: "#1C2B36",
  muted: "#5C6E7B",         // 4.5:1+ on bg, card and primarySoft (WCAG AA)
  border: "#E1EAEF",
  primary: "#237F9C",       // deeper logo teal: readable with white text
  primaryText: "#FFFFFF",
  primarySoft: "#E2F2F7",
  accent: "#5B87A1",        // logo steel blue
  accentSoft: "#E7EFF5",
  star: "#E9A23B",             // review rating only, never decoration
  danger: "#D0545E",
  dangerSoft: "#FBE8EA",
  success: "#2E9A7A",
  successSoft: "#E1F3EC",
  shadow: "#237F9C",
  gradient: ["#D9EFF6", "#E5EDF4"] as [string, string],
  heroText: "#174A5E",
  bubbleMine: "#237F9C",
  bubbleMineText: "#FFFFFF",
  bubbleOther: "#FFFFFF",
  bubbleOtherText: "#1C2B36",
  switchThumb: "#FFFFFF",
};
const dark: typeof light = {
  bg: "#0E161C",
  card: "#16222B",
  text: "#E9F2F6",
  muted: "#91A5B2",
  border: "#24343F",
  primary: "#5CC2DD",
  primaryText: "#08202A",
  primarySoft: "#14323E",
  accent: "#8DB2C9",
  accentSoft: "#1B2B37",
  star: "#F2B655",
  danger: "#EE8C94",
  dangerSoft: "#3A2026",
  success: "#5FCBA8",
  successSoft: "#15322B",
  shadow: "#000000",
  gradient: ["#123341", "#1A2A37"] as [string, string],
  heroText: "#D3EEF6",
  bubbleMine: "#5CC2DD",
  bubbleMineText: "#08202A",
  bubbleOther: "#1C2A34",
  bubbleOtherText: "#E9F2F6",
  switchThumb: "#F4F8FA",
};
export type Theme = typeof light;
export const themes = { light, dark };
export function useTheme(): Theme {
  const scheme = useColorScheme();
  // Web pages are prerendered in light mode; dark applies right after hydration (no mismatch).
  return useHydrated() && scheme === "dark" ? dark : light;
}
export const radius = 20;
export const space = (n: number) => n * 4;

/** Soft drop shadow used by cards (works on iOS, Android elevation and web). */
export const softShadow = (c: Theme) => ({
  shadowColor: c.shadow, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2,
});

/** Pastel avatar colours, picked by name so each person keeps the same colour. */
const AVATAR_COLORS = [
  ["#D9EFF6", "#1D6B84"], ["#E3EAF2", "#3F5F78"], ["#E2F2EC", "#2D6E5A"],
  ["#F3ECDD", "#7A6130"], ["#E8E6F3", "#4E4880"], ["#F4E6E2", "#8A4E40"],
] as const;
export function avatarColors(name: string): readonly [string, string] {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
