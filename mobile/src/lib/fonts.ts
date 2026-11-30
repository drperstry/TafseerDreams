// IBM Plex Sans Arabic: one family with clean Arabic + Latin glyphs.
// Only the two weights we use are bundled (~2 × 200KB).
export const FONT = {
  regular: "PlexArabic",
  bold: "PlexArabic-Bold",
};

export const fontAssets = {
  [FONT.regular]: require("@expo-google-fonts/ibm-plex-sans-arabic/400Regular/IBMPlexSansArabic_400Regular.ttf"),
  [FONT.bold]: require("@expo-google-fonts/ibm-plex-sans-arabic/700Bold/IBMPlexSansArabic_700Bold.ttf"),
};
