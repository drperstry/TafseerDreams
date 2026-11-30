import { router, Tabs } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { FONT } from "@/lib/fonts";
import { t } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { badgeText, useUnreadCounts } from "@/lib/unread";

const icon = (e: string) => ({ focused }: { focused: boolean }) => <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{e}</Text>;

export default function TabsLayout() {
  const { profile } = useAuth();
  const c = useTheme();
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
      <Text style={{ fontSize: 20 }}>🔔</Text>
      {bellCount ? (
        <View style={{ position: "absolute", top: -4, right: -8, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontSize: 11, fontFamily: FONT.bold }}>{bellCount}</Text>
        </View>
      ) : null}
    </Pressable>
  );
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.card },
        headerTintColor: c.text,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border },
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontFamily: FONT.regular },
        headerTitleStyle: { fontFamily: FONT.bold },
        headerRight: bell,
      }}
    >
      <Tabs.Screen name="index" options={{ title: role === "admin" ? t("admin") : t("home"), tabBarIcon: icon(role === "admin" ? "📊" : "🌙") }} />
      <Tabs.Screen name="orders" options={{ title: role === "mofaser" ? t("incoming") : t("orders"), tabBarIcon: icon("📜"), href: role === "admin" ? null : undefined }} />
      <Tabs.Screen name="inbox" options={{ title: t("inbox"), tabBarIcon: icon("💬"), tabBarBadge: badgeText(unread.chats), tabBarBadgeStyle: { backgroundColor: c.accent } }} />
      <Tabs.Screen name="manage" options={{ title: role === "admin" ? t("manage") : t("myWork"), tabBarIcon: icon("🛠"), href: role === "user" ? null : undefined }} />
      <Tabs.Screen name="profile" options={{ title: t("profile"), tabBarIcon: icon("👤") }} />
    </Tabs>
  );
}
