import "@/lib/alert-polyfill";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { useEffect, useState } from "react";
import { Loading } from "@/components/ui";
import { AuthProvider, useAuth } from "@/lib/auth";
import { FeaturesProvider } from "@/lib/features";
import { fontAssets, FONT } from "@/lib/fonts";
import { initFontScale } from "@/lib/fontScale";
import { initLocale, t } from "@/lib/i18n";
import { PayProvider } from "@/lib/pay";
import { registerForPush, useNotificationRouting } from "@/lib/push";
import { useTheme } from "@/lib/theme";

function RootStack() {
  const { session, loading } = useAuth();
  const c = useTheme();
  useNotificationRouting(!loading && !!session);

  useEffect(() => {
    if (session?.user.id) registerForPush(session.user.id).catch(() => {});
  }, [session?.user.id]);

  if (loading) return <Loading />;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerShadowVisible: false,
        headerTintColor: c.primary,
        headerTitleStyle: { fontFamily: FONT.bold, color: c.text },
        contentStyle: { backgroundColor: c.bg },
        headerBackButtonDisplayMode: "minimal",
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
      <Stack.Protected guard={!!session}>
        {/* First sign-in: confirm 18+ and the Terms once ((tabs)/_layout redirects here). */}
        <Stack.Screen name="accept-terms" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="mofaser/[id]" options={{ title: "" }} />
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
        <Stack.Screen name="admin/analytics" options={{ title: t("analytics") }} />
        <Stack.Screen name="order/bank" options={{ title: t("payBank") }} />
        <Stack.Screen name="complaints/index" options={{ title: t("complaints") }} />
        <Stack.Screen name="complaints/new" options={{ title: t("fileComplaint") }} />
        <Stack.Screen name="complaints/[id]" options={{ title: "" }} />
        <Stack.Screen name="stories/[id]" options={{ title: t("storiesTitle") }} />
        <Stack.Screen name="stories/share" options={{ title: t("shareStory") }} />
        <Stack.Screen name="stories/mofaser/[id]" options={{ title: t("storiesTitle") }} />
        <Stack.Screen name="symbols/index" options={{ title: t("symbolsTitle") }} />
        <Stack.Screen name="symbols/[id]" options={{ title: t("symbolsTitle") }} />
        <Stack.Screen name="feed/index" options={{ title: t("feedTitle") }} />
        <Stack.Screen name="feed/[id]" options={{ title: t("feedTitle") }} />
        <Stack.Screen name="admin/symbols" options={{ title: t("symbolsTitle") }} />
        <Stack.Screen name="admin/symbol" options={{ title: t("symbolAdd") }} />
        <Stack.Screen name="admin/feed" options={{ title: t("feedReview") }} />
        <Stack.Screen name="blocked" options={{ title: t("blockedUsers") }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const [localeReady, setLocaleReady] = useState(false);
  useEffect(() => { Promise.all([initLocale(), initFontScale()]).finally(() => setLocaleReady(true)); }, []);
  if ((!fontsLoaded && !fontError) || !localeReady) return null; // splash screen stays visible

  return (
    <PayProvider>
      <FeaturesProvider>
        <AuthProvider>
          <StatusBar style="auto" />
          <RootStack />
        </AuthProvider>
      </FeaturesProvider>
    </PayProvider>
  );
}
