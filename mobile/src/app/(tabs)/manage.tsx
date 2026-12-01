import { router } from "expo-router";
import { Alert } from "react-native";
import { Button, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useFeatures } from "@/lib/features";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function Manage() {
  const { profile } = useAuth();
  const { features } = useFeatures();

  async function contactAdmin() {
    const { data, error } = await supabase.rpc("open_admin_channel");
    if (error) return Alert.alert(t("error"), error.message);
    router.push(`/chat/${data}`);
  }

  if (profile?.role === "admin") {
    return (
      <Screen>
        <Txt bold size={18}>{t("admin")}</Txt>
        <Button title={t("applications")} icon="document-text-outline" variant="secondary" onPress={() => router.push("/admin/applications")} />
        <Button title={t("users")} icon="people-outline" variant="secondary" onPress={() => router.push("/admin/users")} />
        <Button title={t("analytics")} icon="stats-chart-outline" variant="secondary" onPress={() => router.push("/admin/analytics")} />
        <Button title={t("allOrders")} icon="receipt-outline" variant="secondary" onPress={() => router.push("/admin/orders")} />
        <Button title={t("complaints")} icon="mail-unread-outline" variant="secondary" onPress={() => router.push("/complaints")} />
        <Button title={t("broadcast")} icon="megaphone-outline" variant="secondary" onPress={() => router.push("/admin/broadcast")} />
        <Button title={t("symbolsManage")} variant="secondary" onPress={() => router.push("/admin/symbols")} />
        <Button title={t("feedReview")} variant="secondary" onPress={() => router.push("/admin/feed")} />
        <Button title={t("settings")} icon="settings-outline" variant="secondary" onPress={() => router.push("/admin/settings")} />
      </Screen>
    );
  }
  return (
    <Screen>
      <Button title={t("myServices")} icon="pricetag-outline" variant="secondary" onPress={() => router.push("/manage/services")} />
      {features.offers ? <Button title={t("sendOffer")} icon="megaphone-outline" variant="secondary" onPress={() => router.push("/manage/offers")} /> : null}
      <Button title={t("earnings")} icon="wallet-outline" variant="secondary" onPress={() => router.push("/manage/earnings")} />
      {features.voice_calls ? <Button title={t("callSlots")} icon="calendar-outline" variant="secondary" onPress={() => router.push("/manage/slots")} /> : null}
      <Button title={t("myReviews")} icon="star-outline" variant="secondary" onPress={() => router.push("/manage/reviews")} />
      <Button title={t("contactAdmin")} icon="shield-checkmark-outline" variant="secondary" onPress={contactAdmin} />
      {features.symbols ? <Button title={t("symbolsTitle")} variant="secondary" onPress={() => router.push("/symbols")} /> : null}
      {features.public_feed ? <Button title={t("feedTitle")} variant="secondary" onPress={() => router.push("/feed")} /> : null}
      <Button title={t("mofaser") + " · " + t("profile")} icon="eye-outline" variant="ghost" onPress={() => router.push(`/mofaser/${profile?.id}`)} />
    </Screen>
  );
}
