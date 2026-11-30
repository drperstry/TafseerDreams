import { useColorScheme } from "react-native";

const light = {
  bg: "#F7F5EF",
  card: "#FFFFFF",
  text: "#14172B",
  muted: "#6B6F86",
  border: "#E6E2D6",
  primary: "#1B2350",
  primaryText: "#FFFFFF",
  accent: "#C9A227",
  danger: "#C0392B",
  success: "#1E8E5A",
  bubbleMine: "#1B2350",
  bubbleMineText: "#FFFFFF",
  bubbleOther: "#ECE8DC",
  bubbleOtherText: "#14172B",
};
const dark: typeof light = {
  bg: "#0B1026",
  card: "#141A3A",
  text: "#F1EEE4",
  muted: "#9AA0BF",
  border: "#252C55",
  primary: "#D4AF37",
  primaryText: "#0B1026",
  accent: "#D4AF37",
  danger: "#E57368",
  success: "#4CC38A",
  bubbleMine: "#D4AF37",
  bubbleMineText: "#0B1026",
  bubbleOther: "#1E2550",
  bubbleOtherText: "#F1EEE4",
};
export type Theme = typeof light;
export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}
export const radius = 14;
export const space = (n: number) => n * 4;
