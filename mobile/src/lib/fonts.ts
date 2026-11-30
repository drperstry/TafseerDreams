// Readex Pro: rounded, friendly, modern; designed for Arabic + Latin together.
// Only the two weights we use are bundled.
export const FONT = {
  regular: "Readex",
  bold: "Readex-SemiBold",
};

export const fontAssets = {
  [FONT.regular]: require("@expo-google-fonts/readex-pro/400Regular/ReadexPro_400Regular.ttf"),
  [FONT.bold]: require("@expo-google-fonts/readex-pro/600SemiBold/ReadexPro_600SemiBold.ttf"),
};
