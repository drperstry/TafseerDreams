import type { ExpoConfig } from "expo/config";
import { AndroidConfig, withAndroidManifest, type ConfigPlugin } from "expo/config-plugins";

// Rename the app in ONE place: APP_NAME (or EXPO_PUBLIC_APP_NAME env var).
const APP_NAME = process.env.EXPO_PUBLIC_APP_NAME ?? "Tafseer";
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? "app.tafseer.mobile";
const PASSKEY_DOMAIN = process.env.EXPO_PUBLIC_PASSKEY_RP_ID ?? "tafseer.app";

// Store compliance: see store/COMPLIANCE.md (App Store Review Guidelines + Google Play policies).
const MIC_USAGE = "Used for live voice consultations with your interpreter (calls are recorded with your consent).";
// react-native-webrtc links camera APIs, so iOS needs a purpose string even though calls are voice only.
const CAMERA_USAGE = "The app does not use your camera: live consultations are voice only.";

// react-native-webrtc ships a screen-share (mediaProjection) foreground service. Calls are voice only:
// remove it so Google Play doesn't require a foreground-service declaration for it.
const withoutScreenShareService: ConfigPlugin = (cfg) =>
  withAndroidManifest(cfg, (c) => {
    c.modResults.manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    const name = "io.livekit.reactnative.webrtc.MediaProjectionService";
    app.service = [...(app.service ?? []).filter((s) => s.$["android:name"] !== name),
      { $: { "android:name": name, "tools:node": "remove" } } as any];
    return c;
  });

// iOS privacy manifest: data the app collects (all linked to the account, none used for tracking).
const collected = (type: string, purposes: string[] = ["NSPrivacyCollectedDataTypePurposeAppFunctionality"]) => ({
  NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
  NSPrivacyCollectedDataTypeLinked: true,
  NSPrivacyCollectedDataTypeTracking: false,
  NSPrivacyCollectedDataTypePurposes: purposes,
});

const config: ExpoConfig = {
  name: APP_NAME,
  slug: "tafseer-dreams",
  scheme: "tafseer",
  version: "1.0.0",
  // OTA updates only reach builds of the same app version (native code may differ between versions).
  runtimeVersion: { policy: "appVersion" },
  orientation: "portrait",
  icon: "./assets/icon.png", // 1024x1024, no transparency (App Store); regenerate: node scripts/brand/render-brand.mjs
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: false,
    bundleIdentifier: BUNDLE_ID,
    buildNumber: "1", // EAS production builds auto-increment it remotely (eas.json appVersionSource: remote)
    usesAppleSignIn: true, // Guideline 4.8: Sign in with Apple next to Google sign-in
    // Only standard HTTPS/TLS and WebRTC DTLS-SRTP (exempt): no export compliance documents needed.
    config: { usesNonExemptEncryption: false },
    // Passkeys require an apple-app-site-association file on this domain.
    associatedDomains: [`webcredentials:${PASSKEY_DOMAIN}`],
    infoPlist: {
      NSMicrophoneUsageDescription: MIC_USAGE,
      NSCameraUsageDescription: CAMERA_USAGE,
      // "audio" keeps a live call running in the background. No "voip": there is no PushKit/CallKit
      // (Guideline 2.5.4 rejects background modes the app doesn't use).
      UIBackgroundModes: ["audio", "remote-notification"],
    },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      // Required-reason APIs used by React Native / Expo modules (AsyncStorage, file system, timers, disk checks).
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["C617.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime", NSPrivacyAccessedAPITypeReasons: ["35F9.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace", NSPrivacyAccessedAPITypeReasons: ["E174.1"] },
      ],
      NSPrivacyCollectedDataTypes: [
        collected("EmailAddress"),
        collected("PhoneNumber"),
        collected("Name"),
        collected("EmailsOrTextMessages"), // in-app chat with the interpreter / support
        collected("OtherUserContent"), // dream text, reviews, complaints, stories
        collected("PurchaseHistory"),
        collected("PaymentInfo"), // entered in the Stripe / Moyasar payment sheets, processed by them
        collected("UserID"),
        collected("DeviceID"), // push notification token
        collected("ProductInteraction"), // interpreter profile views (one per visitor per day)
      ],
    },
  },
  // Localised iOS app name and permission texts (InfoPlist.strings).
  locales: { ar: "./locales/ar.json", en: "./locales/en.json" },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      backgroundColor: "#237F9C", // brand teal (behind the gradient layer)
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    versionCode: 1, // EAS production builds auto-increment it remotely
    // Auth tokens live in SecureStore/AsyncStorage: keep them out of cloud backups and device transfers.
    allowBackup: false,
    permissions: ["RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS", "POST_NOTIFICATIONS"],
    // Added by libraries but not used (voice-only calls, no uploads, no overlays).
    blockedPermissions: [
      "android.permission.CAMERA",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.READ_MEDIA_VIDEO",
      "android.permission.READ_MEDIA_AUDIO",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.ACCESS_COARSE_LOCATION",
      "android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION",
      "android.permission.FOREGROUND_SERVICE", // no foreground service is declared once screen share is removed
    ],
  },
  plugins: [
    ["expo-router", { sitemap: false }], // no /_sitemap debug page in the web export
    ["expo-secure-store", { faceIDPermission: false }], // no Face ID use: no generic purpose string
    // expo-audio: microphone permission only; no background playback service (no Play foreground-service declaration).
    ["expo-audio", { microphonePermission: MIC_USAGE, recordAudioAndroid: true, enableBackgroundPlayback: false }],
    "expo-apple-authentication",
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
    ["@config-plugins/react-native-webrtc", { cameraPermission: CAMERA_USAGE, microphonePermission: MIC_USAGE }],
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

// Local plugin applied directly (the ExpoConfig plugins list only types package names).
export default withoutScreenShareService(config);
