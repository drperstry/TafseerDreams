import "@/lib/alert-polyfill";
import { Stack, usePathname, useSegments } from "expo-router";
import { Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { useEffect, useState } from "react";
import { WebHomeLink } from "@/components/Landing";
import { Button, Loading, Txt } from "@/components/ui";
import { View } from "react-native";
import { AuthProvider, useAuth } from "@/lib/auth";
import { FeaturesProvider } from "@/lib/features";
import { fontAssets, FONT } from "@/lib/fonts";
import { initFontScale } from "@/lib/fontScale";
import { applyLocale, getLocale, initLocale, t, webSavedLocale } from "@/lib/i18n";
import { PayProvider } from "@/lib/pay";
import { registerForPush, useNotificationRouting } from "@/lib/push";
import { isPublicPath } from "@/lib/seo";
import { useTheme } from "@/lib/theme";

function RootStack() {
  const { session, profile, loading, profileLoading, refreshProfile } = useAuth();
  const [retrying, setRetrying] = useState(false);
  const c = useTheme();
  const pathname = usePathname();
  const segments = useSegments();
  useNotificationRouting(!loading && !!session);

  useEffect(() => {
    if (session?.user.id) registerForPush(session.user.id).catch(() => {});
  }, [session?.user.id]);

  // Web: public pages render at once (and in the prerendered HTML) as signed out;
  // private pages wait for the session so a deep link is not redirected away.
  const publicWeb = Platform.OS === "web" && (isPublicPath(pathname) || segments[0] === "+not-found");
  // Signed in but the profile didn't load (offline): private screens need it, so offer a retry
  // instead of rendering screens that would fail without it.
  if (!loading && !profileLoading && session && !profile && !publicWeb) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24, backgroundColor: c.bg }}>
        <Txt muted style={{ textAlign: "center" }}>{t("networkError")}</Txt>
        <Button title={t("retry")} loading={retrying} onPress={async () => { setRetrying(true); try { await refreshProfile(); } finally { setRetrying(false); } }} />
      </View>
    );
  }
  if ((loading || (session && !profile && profileLoading)) && !publicWeb) {
    return (
      <>
        {Platform.OS === "web" ? <meta name="robots" content="noindex" /> : null}
        <Loading />
      </>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerShadowVisible: false,
        headerTintColor: c.primary,
        headerTitleStyle: { fontFamily: FONT.bold, color: c.text },
        contentStyle: { backgroundColor: c.bg },
        headerBackButtonDisplayMode: "minimal",
        // Web, signed out: public pages opened from search have no back stack; link to the home page.
        headerRight: Platform.OS === "web" && !session ? () => <WebHomeLink /> : undefined,
      }}
    >
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
      {/* Public pages (signed in or not): store listings and the web link to them. */}
      <Stack.Screen name="privacy" options={{ title: t("privacyPolicy") }} />
      <Stack.Screen name="terms" options={{ title: t("termsOfUse") }} />
      <Stack.Screen name="help" options={{ title: t("helpTitle") }} />
      <Stack.Screen name="delete-account" options={{ title: t("deleteAccountTitle") }} />
      {/* Free content, readable signed out too (and indexed by search engines on the web). */}
      <Stack.Screen name="symbols/index" options={{ title: t("symbolsTitle") }} />
      <Stack.Screen name="symbols/[id]" options={{ title: t("symbolsTitle") }} />
      <Stack.Screen name="feed/index" options={{ title: t("feedTitle") }} />
      <Stack.Screen name="feed/[id]" options={{ title: t("feedTitle") }} />
      <Stack.Screen name="mofaser/[id]" options={{ title: "" }} />
      <Stack.Protected guard={!!session}>
        {/* First sign-in: confirm 18+ and the Terms once ((tabs)/_layout redirects here). */}
        <Stack.Screen name="accept-terms" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="order/new" options={{ title: t("request"), presentation: "modal" }} />
        <Stack.Screen name="chat/[id]" options={{ title: "" }} />
        <Stack.Screen name="call/[id]" options={{ headerShown: false, presentation: "fullScreenModal" }} />
        <Stack.Screen name="notifications" options={{ title: t("notifications") }} />
        <Stack.Screen name="support" options={{ title: t("support") }} />
        <Stack.Screen name="apply" options={{ title: t("becomeMofaser") }} />
        <Stack.Screen name="manage/services" options={{ title: t("myServices") }} />
        <Stack.Screen name="manage/offers" options={{ title: t("offers") }} />
        <Stack.Screen name="manage/earnings" options={{ title: t("earnings") }} />
        <Stack.Screen name="manage/reviews" options={{ title: t("myReviews") }} />
        <Stack.Screen name="manage/slots" options={{ title: t("callSlots") }} />
        <Stack.Screen name="call/book" options={{ title: t("bookCallTime") }} />
        <Stack.Screen name="admin/applications" options={{ title: t("applications") }} />
        <Stack.Screen name="admin/users" options={{ title: t("users") }} />
        <Stack.Screen name="admin/settings" options={{ title: t("settings") }} />
        <Stack.Screen name="admin/broadcast" options={{ title: t("broadcast") }} />
        <Stack.Screen name="admin/orders" options={{ title: t("allOrders") }} />
        <Stack.Screen name="admin/order/[id]" options={{ title: "" }} />
        <Stack.Screen name="admin/features" options={{ title: t("featuresTitle") }} />
        <Stack.Screen name="admin/audit" options={{ title: t("auditTitle") }} />
        <Stack.Screen name="admin/analytics" options={{ title: t("analytics") }} />
        <Stack.Screen name="order/bank" options={{ title: t("payBank") }} />
        <Stack.Screen name="complaints/index" options={{ title: t("complaints") }} />
        <Stack.Screen name="complaints/new" options={{ title: t("fileComplaint") }} />
        <Stack.Screen name="complaints/[id]" options={{ title: "" }} />
        <Stack.Screen name="stories/[id]" options={{ title: t("storiesTitle") }} />
        <Stack.Screen name="stories/share" options={{ title: t("shareStory") }} />
        <Stack.Screen name="stories/mofaser/[id]" options={{ title: t("storiesTitle") }} />
        <Stack.Screen name="admin/symbols" options={{ title: t("symbolsTitle") }} />
        <Stack.Screen name="admin/symbol" options={{ title: t("symbolAdd") }} />
        <Stack.Screen name="admin/feed" options={{ title: t("feedReview") }} />
        <Stack.Screen name="blocked" options={{ title: t("blockedUsers") }} />
      </Stack.Protected>
    </Stack>
  );
}

/** Any uncaught render error lands here instead of a blank app (expo-router error boundary). */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24, backgroundColor: c.bg }}>
      <Txt bold size={20} style={{ textAlign: "center" }}>{t("crashTitle")}</Txt>
      <Txt muted style={{ textAlign: "center" }}>{t("crashBody")}</Txt>
      {__DEV__ ? <Txt muted size={12} selectable style={{ textAlign: "center" }}>{error.message}</Txt> : null}
      <Button title={t("retry")} onPress={() => { retry(); }} />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const [localeReady, setLocaleReady] = useState(false);
  const [lang, setLang] = useState(getLocale());
  useEffect(() => {
    if (Platform.OS === "web") {
      initFontScale();
      setLang(webSavedLocale());
      return;
    }
    Promise.all([initLocale(), initFontScale()]).finally(() => setLocaleReady(true));
  }, []);
  // Native: the splash screen stays until fonts + language are ready. Web: render at once so the
  // prerendered (Arabic) HTML hydrates; a saved English choice is applied in this render and
  // remounts the tree via `key`, so nothing still hydrating sees a different language.
  if (Platform.OS === "web" && lang !== getLocale()) applyLocale(lang);
  if (Platform.OS !== "web" && ((!fontsLoaded && !fontError) || !localeReady)) return null;

  return (
    <PayProvider key={lang}>
      <FeaturesProvider>
        <AuthProvider>
          <StatusBar style="auto" />
          <RootStack />
        </AuthProvider>
      </FeaturesProvider>
    </PayProvider>
  );
}
