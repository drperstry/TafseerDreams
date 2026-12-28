import { router, useFocusEffect } from "expo-router";
import { useCallback, useState, type ComponentProps } from "react";
import { Alert, Pressable, View } from "react-native";
import { Button, Card, Icon, Row, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { isRTL, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { softShadow, space, useTheme } from "@/lib/theme";

export default function Manage() {
  const { profile } = useAuth();
  const { features } = useFeatures();

  async function contactAdmin() {
    const { data, error } = await supabase.rpc("open_admin_channel");
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    router.push(`/chat/${data}`);
  }

  if (profile?.role === "admin") return <AdminHome />;
  return (
    <Screen>
      <Button title={t("myServices")} icon="pricetag-outline" variant="secondary" onPress={() => router.push("/manage/services")} />
      {features.offers ? <Button title={t("sendOffer")} icon="megaphone-outline" variant="secondary" onPress={() => router.push("/manage/offers")} /> : null}
      <Button title={t("earnings")} icon="wallet-outline" variant="secondary" onPress={() => router.push("/manage/earnings")} />
      {features.voice_calls ? <Button title={t("callSlots")} icon="calendar-outline" variant="secondary" onPress={() => router.push("/manage/slots")} /> : null}
      <Button title={t("myReviews")} icon="chatbox-outline" variant="secondary" onPress={() => router.push("/manage/reviews")} />
      <Button title={t("contactAdmin")} icon="shield-checkmark-outline" variant="secondary" onPress={contactAdmin} />
      {features.symbols ? <Button title={t("symbolsTitle")} variant="secondary" onPress={() => router.push("/symbols")} /> : null}
      {features.public_feed ? <Button title={t("feedTitle")} variant="secondary" onPress={() => router.push("/feed")} /> : null}
      <Button title={t("mofaser") + " · " + t("profile")} icon="eye-outline" variant="ghost" onPress={() => router.push(`/mofaser/${profile?.id}`)} />
    </Screen>
  );
}

type IconName = ComponentProps<typeof Icon>["name"];

/** Count tile on the admin home: opens Requests on that tab. */
function Tile({ label, value, icon, tone, onPress }: { label: string; value: number; icon: IconName; tone?: "danger"; onPress: () => void }) {
  const c = useTheme();
  const color = tone === "danger" && value > 0 ? c.danger : c.primary;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => ({ flexBasis: "47%", flexGrow: 1, backgroundColor: c.card, borderRadius: 18, padding: space(3.5), gap: space(1),
        transform: [{ scale: pressed ? 0.98 : 1 }], ...softShadow(c) })}>
      <Icon name={icon} size={20} color={color} />
      <Txt bold size={24} style={{ color }}>{String(value)}</Txt>
      <Txt muted size={13}>{label}</Txt>
    </Pressable>
  );
}

/** Admin menu row. */
function Item({ title, icon, onPress }: { title: string; icon: IconName; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ paddingVertical: space(2.5), opacity: pressed ? 0.6 : 1 })}>
      <Row gap={3}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
          <Icon name={icon} size={18} color={c.primary} />
        </View>
        <Txt style={{ flex: 1 }}>{title}</Txt>
        <Icon name="chevron-forward" size={18} color={c.muted} style={{ transform: [{ scaleX: isRTL() ? -1 : 1 }] }} />
      </Row>
    </Pressable>
  );
}

function AdminHome() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useFocusEffect(useCallback(() => {
    supabase.rpc("admin_order_counts").then(({ data }) => { if (data) setCounts(data as Record<string, number>); });
  }, []));
  const go = (tab: string) => router.push({ pathname: "/admin/orders", params: { tab } });
  const n = (k: string) => counts[k] ?? 0;
  return (
    <Screen onRefresh={() => supabase.rpc("admin_order_counts").then(({ data }) => { if (data) setCounts(data as Record<string, number>); })}>
      <Txt bold size={18} accessibilityRole="header">{t("adminRequestsNow")}</Txt>
      <Row style={{ flexWrap: "wrap" }} gap={3}>
        <Tile label={t("status_paid")} value={n("paid")} icon="hourglass-outline" onPress={() => go("paid")} />
        <Tile label={t("status_in_progress")} value={n("in_progress")} icon="create-outline" onPress={() => go("in_progress")} />
        <Tile label={t("reqTabOverdue")} value={n("overdue")} icon="alert-circle-outline" tone="danger" onPress={() => go("overdue")} />
        <Tile label={t("reqBankWaiting")} value={n("bank_waiting")} icon="business-outline" onPress={() => go("bank_waiting")} />
        <Tile label={t("status_refund_pending")} value={n("refund_pending")} icon="return-down-back-outline" tone="danger" onPress={() => go("refunds")} />
        <Tile label={t("reqTabAll")} value={n("total")} icon="receipt-outline" onPress={() => go("all")} />
      </Row>
      <Card>
        <Txt bold muted size={13}>{t("adminSectionRequests")}</Txt>
        <Item title={t("allOrders")} icon="receipt-outline" onPress={() => go("all")} />
        <Item title={t("complaints")} icon="mail-unread-outline" onPress={() => router.push("/complaints")} />
        <Item title={t("analytics")} icon="stats-chart-outline" onPress={() => router.push("/admin/analytics")} />
      </Card>
      <Card>
        <Txt bold muted size={13}>{t("adminSectionPeople")}</Txt>
        <Item title={t("users")} icon="people-outline" onPress={() => router.push("/admin/users")} />
        <Item title={t("applications")} icon="document-text-outline" onPress={() => router.push("/admin/applications")} />
        <Item title={t("broadcast")} icon="megaphone-outline" onPress={() => router.push("/admin/broadcast")} />
      </Card>
      <Card>
        <Txt bold muted size={13}>{t("adminSectionContent")}</Txt>
        <Item title={t("symbolsManage")} icon="book-outline" onPress={() => router.push("/admin/symbols")} />
        <Item title={t("feedReview")} icon="reader-outline" onPress={() => router.push("/admin/feed")} />
      </Card>
      <Card>
        <Txt bold muted size={13}>{t("adminSectionPlatform")}</Txt>
        <Item title={t("featuresTitle")} icon="toggle-outline" onPress={() => router.push("/admin/features")} />
        <Item title={t("settings")} icon="settings-outline" onPress={() => router.push("/admin/settings")} />
        <Item title={t("auditTitle")} icon="shield-checkmark-outline" onPress={() => router.push("/admin/audit")} />
      </Card>
    </Screen>
  );
}
