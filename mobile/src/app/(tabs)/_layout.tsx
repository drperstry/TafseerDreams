import { Redirect, router, Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, Pressable, Text, View, type ColorValue } from "react-native";
import { useAuth } from "@/lib/auth";
import { useFeatures } from "@/lib/features";
import { FONT } from "@/lib/fonts";
import { useFontScale } from "@/lib/fontScale";
import { t } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { badgeText, useUnreadCounts } from "@/lib/unread";

type IconName = keyof typeof Ionicons.glyphMap;
const icon = (name: string) => ({ focused, color }: { focused: boolean; color: ColorValue }) => (
  <Ionicons name={(focused ? name : `${name}-outline`) as IconName} size={24} color={color as string} />
);

export default function TabsLayout() {
  const { profile } = useAuth();
  const c = useTheme();
  const k = useFontScale();
  const { features } = useFeatures();
  const role = profile?.role ?? "user";
  const unread = useUnreadCounts(!!profile);
  const bellCount = badgeText(unread.notifications);
  const bell = () => (
    <Pressable
      onPress={() => router.push("/notifications")}
      hitSlop={8}
      style={{ marginHorizontal: 16 }}
      accessibilityRole="button"
      accessibilityLabel={bellCount ? `${t("notifications")}: ${t("unreadCount", { n: bellCount })}` : t("notifications")}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="notifications-outline" size={22} color={c.primary} />
      </View>
      {bellCount ? (
        <View style={{ position: "absolute", top: -2, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.bg }}>
          <Text style={{ color: "#fff", fontSize: 10, fontFamily: FONT.bold }}>{bellCount}</Text>
        </View>
      ) : null}
    </Pressable>
  );
  // Store age gate: confirm 18+ and the Terms once, on first sign-in.
  if (profile && !profile.terms_accepted_at) return <Redirect href="/accept-terms" />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerShadowVisible: false,
        headerTintColor: c.text,
        tabBarStyle: {
          backgroundColor: c.card, borderTopWidth: 0, shadowColor: c.shadow, shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: -4 }, elevation: 12,
          // web has no safe-area inset: give labels room so they aren't clipped
          ...(Platform.OS === "web" ? { height: 56 + 12 * k, paddingTop: 6, paddingBottom: 10 } : { paddingTop: 6 }),
        },
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontFamily: FONT.bold, fontSize: 11 * k, lineHeight: 16 * k },
        headerTitleStyle: { fontFamily: FONT.bold, fontSize: 22 * k },
        headerTitleAlign: "left",
        headerRight: bell,
      }}
    >
      <Tabs.Screen name="index" options={{ title: role === "admin" ? t("admin") : t("home"), tabBarIcon: icon(role === "admin" ? "stats-chart" : "moon") }} />
      <Tabs.Screen name="stories" options={{ title: t("storiesTab"), headerTitle: t("storiesTitle"), tabBarIcon: icon("sparkles"), href: role === "mofaser" || !features.fulfilled_stories ? null : undefined }} />
      <Tabs.Screen name="orders" options={{ title: role === "mofaser" ? t("incoming") : t("orders"), tabBarIcon: icon("document-text"), href: role === "admin" ? null : undefined }} />
      <Tabs.Screen name="inbox" options={{ title: t("inbox"), tabBarIcon: icon("chatbubbles"), tabBarBadge: badgeText(unread.chats), tabBarBadgeStyle: { backgroundColor: c.accent, fontFamily: FONT.bold, fontSize: 10 } }} />
      <Tabs.Screen name="manage" options={{ title: role === "admin" ? t("manage") : t("myWork"), tabBarIcon: icon("briefcase"), href: role === "user" ? null : undefined }} />
      <Tabs.Screen name="profile" options={{ title: t("profile"), tabBarIcon: icon("person") }} />
    </Tabs>
  );
}
