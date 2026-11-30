import { StripeProvider } from "@stripe/stripe-react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { useEffect, useState } from "react";
import { Loading } from "@/components/ui";
import { AuthProvider, useAuth } from "@/lib/auth";
import { APPLE_MERCHANT_ID, STRIPE_PUBLISHABLE_KEY } from "@/lib/config";
import { fontAssets, FONT } from "@/lib/fonts";
import { initLocale, t } from "@/lib/i18n";
import { registerForPush, useNotificationRouting } from "@/lib/push";
import { useTheme } from "@/lib/theme";

function RootStack() {
  const { session, loading } = useAuth();
  const c = useTheme();
  useNotificationRouting();

  useEffect(() => {
    if (session?.user.id) registerForPush(session.user.id).catch(() => {});
  }, [session?.user.id]);

  if (loading) return <Loading />;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.card },
        headerTintColor: c.text,
        headerTitleStyle: { fontFamily: FONT.bold },
        contentStyle: { backgroundColor: c.bg },
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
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
        <Stack.Screen name="admin/applications" options={{ title: t("applications") }} />
        <Stack.Screen name="admin/users" options={{ title: t("users") }} />
        <Stack.Screen name="admin/settings" options={{ title: t("settings") }} />
        <Stack.Screen name="admin/broadcast" options={{ title: t("broadcast") }} />
        <Stack.Screen name="admin/orders" options={{ title: t("allOrders") }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const [localeReady, setLocaleReady] = useState(false);
  useEffect(() => { initLocale().finally(() => setLocaleReady(true)); }, []);
  if ((!fontsLoaded && !fontError) || !localeReady) return null; // splash screen stays visible

  return (
    <StripeProvider publishableKey={STRIPE_PUBLISHABLE_KEY} merchantIdentifier={APPLE_MERCHANT_ID} urlScheme="tafseer">
      <AuthProvider>
        <StatusBar style="auto" />
        <RootStack />
      </AuthProvider>
    </StripeProvider>
  );
}
