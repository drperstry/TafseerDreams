import { useColorScheme } from "react-native";

// Soft, warm palette: blush cream background, plum primary, peach accent.
const light = {
  bg: "#FBF6F5",
  card: "#FFFFFF",
  text: "#2E2233",
  muted: "#8F8293",
  border: "#F1E5EA",
  primary: "#9C5B8F",
  primaryText: "#FFFFFF",
  primarySoft: "#F6E8F1",
  accent: "#E59A7A",
  accentSoft: "#FCEDE6",
  star: "#F2B04E",
  danger: "#D6616B",
  dangerSoft: "#FBE7E9",
  success: "#3E9E82",
  successSoft: "#E3F4EE",
  shadow: "#9C5B8F",
  gradient: ["#F7E3EE", "#FCEDE6"] as [string, string],
  heroText: "#5E2F56",
  bubbleMine: "#9C5B8F",
  bubbleMineText: "#FFFFFF",
  bubbleOther: "#FFFFFF",
  bubbleOtherText: "#2E2233",
};
const dark: typeof light = {
  bg: "#19131E",
  card: "#251C2C",
  text: "#F6EDF3",
  muted: "#B2A3B6",
  border: "#362A3F",
  primary: "#E0A9D3",
  primaryText: "#2A1630",
  primarySoft: "#36253D",
  accent: "#F2B39A",
  accentSoft: "#3B2A2A",
  star: "#F5BF66",
  danger: "#F08A92",
  dangerSoft: "#3E2229",
  success: "#6CCBAE",
  successSoft: "#1E3430",
  shadow: "#000000",
  gradient: ["#3A2541", "#3B2A2E"] as [string, string],
  heroText: "#F6DDEE",
  bubbleMine: "#E0A9D3",
  bubbleMineText: "#2A1630",
  bubbleOther: "#2E2336",
  bubbleOtherText: "#F6EDF3",
};
export type Theme = typeof light;
export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}
export const radius = 20;
export const space = (n: number) => n * 4;

/** Soft drop shadow used by cards (works on iOS, Android elevation and web). */
export const softShadow = (c: Theme) => ({
  shadowColor: c.shadow, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2,
});

/** Pastel avatar colours, picked by name so each person keeps the same colour. */
const AVATAR_COLORS = [
  ["#F7D9E3", "#8A3B5C"], ["#E6DDF7", "#5A3F8F"], ["#FCE3D3", "#9A4E2B"],
  ["#D8EFE6", "#2F6F5A"], ["#DCEAF8", "#2E5A86"], ["#F6E7C8", "#7A5A17"],
] as const;
export function avatarColors(name: string): readonly [string, string] {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
