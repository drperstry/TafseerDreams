import { Tabs } from "expo-router";
import { Text } from "react-native";
import { useAuth } from "@/lib/auth";
import { FONT } from "@/lib/fonts";
import { t } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

const icon = (e: string) => ({ focused }: { focused: boolean }) => <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{e}</Text>;

export default function TabsLayout() {
  const { profile } = useAuth();
  const c = useTheme();
  const role = profile?.role ?? "user";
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
      }}
    >
      <Tabs.Screen name="index" options={{ title: role === "admin" ? t("admin") : t("home"), tabBarIcon: icon(role === "admin" ? "📊" : "🌙") }} />
      <Tabs.Screen name="orders" options={{ title: role === "mofaser" ? t("incoming") : t("orders"), tabBarIcon: icon("📜"), href: role === "admin" ? null : undefined }} />
      <Tabs.Screen name="inbox" options={{ title: t("inbox"), tabBarIcon: icon("💬") }} />
      <Tabs.Screen name="manage" options={{ title: role === "admin" ? t("manage") : t("myWork"), tabBarIcon: icon("🛠"), href: role === "user" ? null : undefined }} />
      <Tabs.Screen name="profile" options={{ title: t("profile"), tabBarIcon: icon("👤") }} />
    </Tabs>
  );
}
