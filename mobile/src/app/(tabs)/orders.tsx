import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, FlatList, Platform, View } from "react-native";
import { Badge, Button, Card, Empty, IconText, Input, LoadError, Row, StarPicker, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { dreamDraft } from "@/lib/dream-draft";
import { useFeatures } from "@/lib/features";
import { shareToFeed } from "@/lib/feed";
import { dateTime, money, timeAgo } from "@/lib/format";
import { serviceKindLabel, t, type TKey, withinHoursLabel } from "@/lib/i18n";
import { finishMoyasarPayment } from "@/lib/moyasar";
import { orderTimes } from "@/lib/order-times";
import { supabase } from "@/lib/supabase";
import { space } from "@/lib/theme";

const tone = (s: string) => (["completed", "answered"].includes(s) ? "success" : ["cancelled", "expired", "refunded"].includes(s) ? "danger" : "accent") as any;

/** Reply deadline and booked call time of an order that still waits for an answer. */
function OrderTimes({ order }: { order: any }) {
  const { dueAt, late, callAt } = orderTimes(order);
  return (
    <>
      {callAt ? <IconText icon="call-outline" size={13} bold>{t("callScheduledAt", { when: dateTime(callAt) })}</IconText> : null}
      {dueAt ? (
        <Row style={{ flexWrap: "wrap" }}>
          <IconText icon="time-outline" size={13} muted>{`${t("reqDue")}: ${dateTime(dueAt)}`}</IconText>
          {late ? <Badge text={t("late")} tone="danger" /> : null}
        </Row>
      ) : null}
    </>
  );
}

export default function Orders() {
  const { profile } = useAuth();
  const isMofaser = profile?.role === "mofaser";
  const { features } = useFeatures();
  const [orders, setOrders] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [sendingReview, setSendingReview] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const { data, error } = await supabase.from("orders")
      .select("*, services(title), mofaser:profiles!orders_mofaser_id_fkey(display_name), reviews(rating), call_slots(starts_at), fulfilled_stories(id, status), public_dreams(id, status)")
      .eq(isMofaser ? "mofaser_id" : "user_id", profile!.id)
      .or("status.neq.pending_payment,payment_method.eq.bank_transfer")
      .order("created_at", { ascending: false }).limit(100);
    setRefreshing(false);
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setOrders(data);
  }, [isMofaser, profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Web: back from the Moyasar (mada) page with ?pay_order=…&moyasar=success|back.
  const { pay_order: payOrder, moyasar } = useLocalSearchParams<{ pay_order?: string; moyasar?: string }>();
  const finished = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || !payOrder || !moyasar || finished.current === payOrder) return;
    finished.current = payOrder;
    router.setParams({ pay_order: undefined, moyasar: undefined });
    finishMoyasarPayment(payOrder, moyasar === "success")
      .then((o) => {
        if (o !== "cancelled") dreamDraft.clear();
        if (o === "paid") Alert.alert(t("paymentDone"));
        else if (o === "pending") Alert.alert(t("payWebProcessing"));
        else Alert.alert(t("madaNotCompleted"));
        load();
      })
      .catch((e) => Alert.alert(t("error"), t(dbErrorKey(e?.message))));
  }, [payOrder, moyasar, load]);

  async function markFulfilled(id: string) {
    const { error } = await supabase.rpc("mark_dream_fulfilled", { oid: id });
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
    if (!features.fulfilled_stories) return;
    Alert.alert(t("dreamFulfilled"), t("shareStoryAsk"), [
      { text: t("later"), style: "cancel" },
      { text: t("shareStory"), onPress: () => router.push({ pathname: "/stories/share", params: { orderId: id } }) },
    ]);
  }

  async function rpc(fn: string, id: string) {
    const { error } = await supabase.rpc(fn, { oid: id });
    if (error) Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
  }

  function openReview(id: string) {
    setRating(5); setComment(""); setReviewing(id); // never carry a rating over from another order
  }

  async function submitReview(o: any) {
    if (sendingReview) return;
    setSendingReview(true);
    const { error } = await supabase.from("reviews").insert({ order_id: o.id, user_id: profile!.id, mofaser_id: o.mofaser_id, rating, comment: comment.trim() || null });
    setSendingReview(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    if (o.status === "answered") await supabase.rpc("complete_order", { oid: o.id });
    setReviewing(null); setComment(""); load();
  }

  return (
    <FlatList
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={orders}
      keyExtractor={(o) => o.id}
      refreshing={refreshing}
      onRefresh={load}
      ListHeaderComponent={<LoadError error={loadError} onRetry={load} />}
      ListEmptyComponent={loadError ? undefined :
        <View style={{ gap: space(3) }}>
          <Empty />
          {!isMofaser ? <Button title={t("topMofasers")} onPress={() => router.push("/")} /> : null}
        </View>
      }
      renderItem={({ item: o }) => (
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold>{isMofaser ? (o.is_anonymous ? t("dreamer") : "") : o.mofaser?.display_name}</Txt>
            <Badge text={t(`status_${o.status}` as any)} tone={tone(o.status)} />
          </Row>
          <Txt muted size={13}>{o.services?.title ?? serviceKindLabel(o.service_kind)} · {money(isMofaser ? o.mofaser_earnings_cents : o.price_cents, o.currency)}{o.tier_hours ? ` · ${withinHoursLabel(o.tier_hours)}` : ""} · {timeAgo(o.created_at)}</Txt>
          <OrderTimes order={o} />
          <Txt numberOfLines={2}>{o.dream_text}</Txt>
          <Row style={{ flexWrap: "wrap" }}>
            {!isMofaser && o.status === "pending_payment" ? (o.bank_submitted_at
              ? <Badge text={`⏳ ${t("bankAwaiting")}`} tone="accent" />
              : <Button title={t("bankComplete")} icon="business-outline" onPress={() => router.push({ pathname: "/order/bank", params: { orderId: o.id } })} />) : null}
            {o.conversation_id ? <Button title={t("openChat")} variant="secondary" onPress={() => router.push(`/chat/${o.conversation_id}`)} /> : null}
            {isMofaser && ["paid", "in_progress"].includes(o.status) ? <Button title={t("markAnswered")} onPress={() => rpc("mark_order_answered", o.id)} /> : null}
            {!isMofaser && ["answered", "completed"].includes(o.status) && !o.reviews && features.reviews ? <Button title={t("rate")} variant={o.status === "completed" ? "secondary" : "primary"} onPress={() => openReview(o.id)} /> : null}
            {!isMofaser && o.status === "answered" && !o.reviews && !features.reviews ? <Button title={t("confirmComplete")} onPress={() => rpc("complete_order", o.id)} /> : null}
            {!isMofaser && o.status === "answered" && o.reviews ? <Button title={t("confirmComplete")} onPress={() => rpc("complete_order", o.id)} /> : null}
            {!isMofaser && ["answered", "completed"].includes(o.status) ? (o.dream_fulfilled_at
              ? <Badge text={t("dreamFulfilled")} tone="success" />
              : <Button title={t("markDreamFulfilled")} icon="checkmark-done-outline" variant="secondary" onPress={() => markFulfilled(o.id)} />) : null}
            {!isMofaser && o.dream_fulfilled_at && features.fulfilled_stories ? (o.fulfilled_stories
              ? <Button title={t(`storyStatus_${o.fulfilled_stories.status}` as any)} icon="ribbon-outline" variant="ghost" onPress={() => router.push(`/stories/${o.fulfilled_stories.id}`)} />
              : <Button title={t("shareStory")} icon="ribbon-outline" onPress={() => router.push({ pathname: "/stories/share", params: { orderId: o.id } })} />) : null}
            {!isMofaser && ["answered", "completed"].includes(o.status) && features.public_feed ? (o.public_dreams
              ? <Button title={t(`feedStatus_${o.public_dreams.status}` as any)} variant="ghost" onPress={() => router.push(`/feed/${o.public_dreams.id}`)} />
              : <Button title={t("feedShare")} variant="secondary" onPress={() => shareToFeed(o.id, (pid) => { load(); router.push(`/feed/${pid}`); })} />) : null}
            {!isMofaser && o.status === "refunded" && o.service_kind === "text" && features.new_orders && features.text_orders ? (
              <Button title={t("reassignOrder")} variant="secondary" onPress={() => router.push({ pathname: "/order/new", params: { reassign: o.id } })} />) : null}
            {!isMofaser && o.status !== "pending_payment" && features.complaints ? (
              <Button title={t("fileComplaint")} variant="ghost" onPress={() => router.push({ pathname: "/complaints/new", params: { orderId: o.id } })} />) : null}
          </Row>
          {reviewing === o.id ? (
            <View style={{ gap: space(2) }}>
              <StarPicker value={rating} onChange={setRating} />
              <Input placeholder={t("writeReview")} value={comment} onChangeText={setComment} multiline style={{ minHeight: 70 }} />
              <Button title={t("send")} loading={sendingReview} onPress={() => submitReview(o)} />
            </View>
          ) : null}
        </Card>
      )}
    />
  );
}
