import type { ExpoConfig } from "expo/config";

// Rename the app in ONE place: APP_NAME (or EXPO_PUBLIC_APP_NAME env var).
const APP_NAME = process.env.EXPO_PUBLIC_APP_NAME ?? "Tafseer";
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? "app.tafseer.mobile";
const PASSKEY_DOMAIN = process.env.EXPO_PUBLIC_PASSKEY_RP_ID ?? "tafseer.app";

const config: ExpoConfig = {
  name: APP_NAME,
  slug: "tafseer-dreams",
  scheme: "tafseer",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png", // 1024x1024, no transparency (App Store); regenerate: node scripts/brand/render-brand.mjs
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: false,
    bundleIdentifier: BUNDLE_ID,
    // Passkeys require an apple-app-site-association file on this domain.
    associatedDomains: [`webcredentials:${PASSKEY_DOMAIN}`],
    infoPlist: {
      NSMicrophoneUsageDescription: "Used for live voice consultations with your interpreter (calls are not recorded).",
      UIBackgroundModes: ["audio", "voip", "remote-notification"],
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      backgroundColor: "#237F9C", // brand teal (behind the gradient layer)
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    permissions: ["RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS", "POST_NOTIFICATIONS"],
  },
  plugins: [
    ["expo-router", { sitemap: false }], // no /_sitemap debug page in the web export
    "expo-secure-store",
    ["expo-audio", { microphonePermission: "Allow $(PRODUCT_NAME) to use the microphone during voice calls." }],
    ["expo-localization", { supportsRTL: true }],
    "expo-image",
    ["expo-notifications", { color: "#237F9C" }], // theme light.primary
    [
      // Splash: logo tile on the theme background (light.bg / dark.bg in src/lib/theme.ts).
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 200,
        resizeMode: "contain",
        backgroundColor: "#F4F8FA",
        dark: { image: "./assets/splash-icon.png", backgroundColor: "#0E161C" },
      },
    ],
    [
      "@stripe/stripe-react-native",
      { merchantIdentifier: process.env.EXPO_PUBLIC_APPLE_MERCHANT_ID ?? "merchant.app.tafseer", enableGooglePay: true },
    ],
    "@livekit/react-native-expo-plugin",
    "@config-plugins/react-native-webrtc",
  ],
  extra: {
    supportsRTL: true,
    eas: { projectId: process.env.EAS_PROJECT_ID },
  },
  // Web build (Vercel): `expo export -p web` prerenders every route to its own HTML (static output) in dist/.
  // Favicons, manifest, robots.txt and sitemap.xml live in public/ (see store/SEO.md).
  web: { bundler: "metro", output: "static" },
  experiments: { typedRoutes: false },
};

export default config;
