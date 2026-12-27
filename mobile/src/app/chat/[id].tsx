import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Badge, Button, Row, Txt, IconText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { chatDraft } from "@/lib/chat-draft";
import { useFeatures } from "@/lib/features";
import { shareToFeed } from "@/lib/feed";
import { clock, dateTime } from "@/lib/format";
import { FONT } from "@/lib/fonts";
import { useFontScale } from "@/lib/fontScale";
import { isRTL, t, withinHoursLabel } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { radius, softShadow, space, useTheme } from "@/lib/theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Message } from "@/lib/types";

const PAGE = 40;

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { features } = useFeatures();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const k = useFontScale();
  const [messages, setMessages] = useState<Message[]>([]);
  const [conv, setConv] = useState<{ kind: string; is_open: boolean; subject: string | null } | null>(null);
  const [order, setOrder] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  // The other member (not an admin / support): can be reported or blocked from the header menu.
  const [other, setOther] = useState<{ id: string; role: string } | null>(null);
  const [blockedByMe, setBlockedByMe] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);

  // The profile can still be loading (or offline): wait for it instead of crashing.
  const meId = profile?.id;
  const markRead = useCallback(() => {
    if (!meId) return;
    supabase.from("conversation_members").update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", id).eq("user_id", meId).then(() => {});
  }, [id, meId]);

  const loadMeta = useCallback(async () => {
    if (!meId) return;
    const [cv, ord, members] = await Promise.all([
      supabase.from("conversations").select("kind, is_open, subject").eq("id", id).single(),
      supabase.from("orders").select("id, status, service_kind, tier_hours, user_id, mofaser_id, is_anonymous, followups_used, ai_summary_opt_in, ai_summary, services(max_followups), call_slots(starts_at), public_dreams(id, status)").eq("conversation_id", id).maybeSingle(),
      supabase.from("conversation_members").select("user_id, profiles(display_name, role)").eq("conversation_id", id).neq("user_id", meId),
    ]);
    setConv(cv.data);
    setOrder(ord.data);
    const other: any = members.data?.[0]?.profiles;
    const anonymousToMe = ord.data?.is_anonymous && ord.data.mofaser_id === meId;
    setTitle(cv.data?.kind === "support" ? `${t("support")}: ${cv.data.subject ?? ""}` : anonymousToMe ? t("dreamer") : other?.display_name ?? "");
    const otherId: string | undefined = members.data?.[0]?.user_id;
    if (cv.data && cv.data.kind !== "support" && otherId && other?.role !== "admin") {
      setOther({ id: otherId, role: other?.role ?? "user" });
      const { count } = await supabase.from("user_blocks").select("blocked_id", { count: "exact", head: true })
        .eq("blocker_id", meId).eq("blocked_id", otherId);
      setBlockedByMe((count ?? 0) > 0);
    } else {
      setOther(null);
    }
  }, [id, meId]);

  const loadingOlder = useRef(false);
  const loadOlder = useCallback(async (before?: string) => {
    // onEndReached fires several times per scroll: one page request at a time.
    if (before && loadingOlder.current) return;
    loadingOlder.current = true;
    try {
      let q = supabase.from("messages").select("*").eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE);
      if (before) q = q.lt("created_at", before);
      const { data } = await q;
      const rows = (data as Message[]) ?? [];
      setHasMore(rows.length === PAGE);
      setMessages((m) => {
        if (!before) return rows;
        const seen = new Set(m.map((x) => x.id));
        return [...m, ...rows.filter((r) => !seen.has(r.id))];
      });
    } finally {
      loadingOlder.current = false;
    }
  }, [id]);

  useEffect(() => {
    loadMeta();
    loadOlder();
    markRead();
    // Realtime only for the open conversation → minimal realtime messages.
    const ch = supabase.channel(`conv:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` }, (payload) => {
        const m = payload.new as Message;
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [m, ...prev]));
        markRead();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` }, (payload) => {
        const m = payload.new as Message;
        setMessages((prev) => prev.map((x) => (x.id === m.id ? m : x)));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, loadMeta, loadOlder, markRead]);

  // Bring back a message that was typed here but not sent (app closed, screen left).
  useEffect(() => {
    if (!meId) return;
    let live = true;
    chatDraft.load(meId, id).then((saved) => {
      if (!live) return;
      if (saved) setText((typed) => typed || saved);
      setDraftLoaded(true);
    });
    return () => { live = false; };
  }, [id, meId]);

  // Save on this device shortly after typing stops. While sending, the draft stays until the server has the message.
  useEffect(() => {
    if (!draftLoaded || sending || !meId) return;
    const timer = setTimeout(() => chatDraft.save(meId, id, text), 400);
    return () => clearTimeout(timer);
  }, [draftLoaded, sending, meId, id, text]);

  async function send() {
    const body = text.trim();
    if (!body || !meId || sending) return;
    setSending(true);
    setText("");
    const { data, error } = await supabase.from("messages").insert({ conversation_id: id, kind: "text", body }).select("*").single();
    if (!error) await chatDraft.save(meId, id, "");
    setSending(false);
    if (error) {
      setText(body);
      return Alert.alert(t("error"), error.message.includes("followup_limit_reached") ? t("followupLimitReached")
        : error.message.includes("user_blocked") ? t("userBlockedError") : error.message);
    }
    if (order && order.user_id === meId && order.status === "answered") loadMeta();
    setMessages((prev) => (prev.some((x) => x.id === data.id) ? prev : [data as Message, ...prev]));
  }

  /** Report a message (long-press / accessibility action) or the other user (header menu). */
  function report(m?: Message) {
    if (m && (m.sender_id === meId || m.kind === "system")) return;
    const target = m?.sender_id ?? other?.id;
    if (!target) return;
    Alert.alert(t("report"), t("reportReason"), [
      { text: t("cancel"), style: "cancel" },
      ...[t("reasonAbuse"), t("reasonFraud"), t("reasonInappropriate")].map((reason) => ({
        text: reason,
        onPress: async () => {
          const { error } = await supabase.from("reports").insert({ reporter_id: meId, target_user_id: target, message_id: m?.id ?? null, reason });
          Alert.alert(error ? t("error") : t("reportSent"), error ? error.message : t("reportReviewed"));
        },
      })),
    ]);
  }

  async function toggleBlock() {
    if (!other) return;
    const { error } = blockedByMe
      ? await supabase.rpc("unblock_user", { target: other.id })
      : await supabase.rpc("block_user", { target: other.id });
    if (error) return Alert.alert(t("error"), error.message);
    setBlockedByMe(!blockedByMe);
    if (!blockedByMe) Alert.alert(t("userBlocked"), t("userBlockedBody"));
  }

  /** Header "more" menu: report or block the other member (UGC safety, App Store 1.2). */
  function openMenu() {
    if (!other) return;
    Alert.alert(title || t("chatOptions"), undefined, [
      { text: t("reportUser"), onPress: () => report() },
      blockedByMe
        ? { text: t("unblockUser"), onPress: toggleBlock }
        : { text: t("blockUser"), style: "destructive" as const, onPress: () => Alert.alert(t("blockUser"), t("blockConfirm"), [
            { text: t("cancel"), style: "cancel" },
            { text: t("blockUser"), style: "destructive", onPress: toggleBlock },
          ]) },
      { text: t("cancel"), style: "cancel" },
    ]);
  }

  // Coming back from the booking screen: refresh the scheduled call time.
  const bookable = order?.service_kind === "voice_call" && ["paid", "in_progress"].includes(order?.status);
  const seen = useRef(false);
  useFocusEffect(useCallback(() => {
    if (seen.current && bookable) loadMeta();
    seen.current = true;
  }, [bookable, loadMeta]));
  const slot = order ? (Array.isArray(order.call_slots) ? order.call_slots[0] : order.call_slots) : null;

  const [acting, setActing] = useState(false);
  async function orderAction(fn: "mark_order_answered" | "complete_order") {
    if (acting) return;
    setActing(true);
    const { error } = await supabase.rpc(fn, { oid: order.id });
    setActing(false);
    if (error) Alert.alert(t("error"), error.message);
    loadMeta();
  }

  const canCall = conv?.is_open && (conv.kind !== "consultation"
    || (order?.service_kind === "voice_call" && ["paid", "in_progress", "answered"].includes(order?.status)));
  const isMofaserHere = order?.mofaser_id === profile?.id;
  const isAdmin = profile?.role === "admin";
  const [summaryOpen, setSummaryOpen] = useState(false);
  const showSummary = (isMofaserHere || isAdmin) && order?.ai_summary_opt_in && order.status !== "pending_payment";

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{
        title,
        headerRight: () => (
          <Row>
            {canCall ? <Pressable onPress={() => router.push(`/call/${id}`)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("call")}><Ionicons name="call-outline" size={22} color={c.primary} /></Pressable> : null}
            {other && !isAdmin ? <Pressable onPress={openMenu} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("chatOptions")}><Ionicons name="ellipsis-horizontal-circle-outline" size={24} color={c.primary} /></Pressable> : null}
            {isAdmin && conv?.is_open ? <Pressable onPress={async () => { await supabase.rpc("close_conversation", { conv: id }); loadMeta(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("a11yCloseChat")}><Ionicons name="close-circle-outline" size={22} color={c.danger} /></Pressable> : null}
          </Row>
        ),
      }} />

      {order ? (
        <View style={{ padding: space(3), marginHorizontal: space(3), marginTop: space(1), borderRadius: radius, backgroundColor: c.card, gap: space(2), ...softShadow(c) }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Row>
              <Badge text={t(`status_${order.status}` as any)} tone="accent" />
              {order.tier_hours ? <Badge text={withinHoursLabel(order.tier_hours)} /> : null}
            </Row>
            {isMofaserHere && ["paid", "in_progress"].includes(order.status) ? <Button title={t("markAnswered")} onPress={() => orderAction("mark_order_answered")} loading={acting} style={{ paddingVertical: 8 }} /> : null}
            {!isMofaserHere && order.status === "answered" ? <Button title={t("confirmComplete")} onPress={() => orderAction("complete_order")} loading={acting} style={{ paddingVertical: 8 }} /> : null}
          </Row>
          {!isMofaserHere && order.status === "answered" && order.services ? (
            <Txt muted>{t("followupsLeft", { n: Math.max(0, order.services.max_followups - order.followups_used) })}</Txt>
          ) : null}
          {showSummary ? (
            <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space(2), gap: space(1.5) }}>
              <Pressable onPress={() => { if (!summaryOpen && !order.ai_summary) loadMeta(); setSummaryOpen((v) => !v); }} accessibilityRole="button" accessibilityLabel={t("aiSummary")}
                accessibilityState={{ expanded: summaryOpen }} hitSlop={6}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Row>
                    <Ionicons name="document-text" size={16} color={c.primary} />
                    <Txt bold>{t("aiSummary")}</Txt>
                  </Row>
                  <Ionicons name={summaryOpen ? "chevron-up" : "chevron-down"} size={18} color={c.muted} />
                </Row>
              </Pressable>
              {summaryOpen ? (
                <>
                  {order.ai_summary ? <Txt selectable>{order.ai_summary}</Txt> : <Txt muted>{t("aiSummaryPending")}</Txt>}
                  <Txt muted size={12}>{t("aiSummaryNote")}</Txt>
                </>
              ) : null}
            </View>
          ) : null}
          {slot?.starts_at ? <Txt bold>{t("callScheduledAt", { when: dateTime(slot.starts_at) })}</Txt> : null}
          {bookable && !isMofaserHere ? (
            <Button title={slot ? t("changeCallTime") : t("bookCallTime")} variant="secondary" style={{ paddingVertical: 8 }}
              onPress={() => router.push({ pathname: "/call/book", params: { order: order.id, mofaser: order.mofaser_id } })} />
          ) : null}
          {order.user_id === profile?.id && order.status === "refunded" && order.service_kind === "text" && features.new_orders && features.text_orders ? (
            <Button title={t("reassignOrder")} variant="secondary" style={{ paddingVertical: 8 }}
              onPress={() => router.push({ pathname: "/order/new", params: { reassign: order.id } })} />
          ) : null}
          {order.user_id === profile?.id && ["answered", "completed"].includes(order.status) && features.public_feed ? (order.public_dreams
            ? <Button title={t(`feedStatus_${order.public_dreams.status}` as any)} variant="ghost" style={{ paddingVertical: 8 }}
                onPress={() => router.push(`/feed/${order.public_dreams.id}`)} />
            : <Button title={t("feedShare")} variant="secondary" style={{ paddingVertical: 8 }}
                onPress={() => shareToFeed(order.id, () => loadMeta())} />) : null}
        </View>
      ) : null}

      <FlatList
        ref={listRef}
        inverted
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: space(3), gap: space(2) }}
        onEndReached={() => hasMore && messages.length && loadOlder(messages[messages.length - 1].created_at)}
        onEndReachedThreshold={0.3}
        renderItem={({ item: m }) => {
          if (m.kind === "system") {
            return (
              <View style={{ backgroundColor: c.accentSoft, borderRadius: radius, padding: space(3.5), marginVertical: space(1) }}>
                <Txt>{m.body}</Txt>
              </View>
            );
          }
          const mine = m.sender_id === profile?.id;
          const fg = mine ? c.bubbleMineText : c.bubbleOtherText;
          if (blockedByMe && !mine && m.sender_id === other?.id) {
            return <Txt muted size={13} style={{ alignSelf: "flex-start", paddingHorizontal: space(2) }}>{t("hiddenBlockedMessage")}</Txt>;
          }
          return (
            <Pressable onLongPress={() => report(m)} accessibilityHint={t("a11yReportHint")} accessibilityActions={[{ name: "longpress", label: t("report") }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "longpress") report(m); }} style={{
              alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%",
              backgroundColor: mine ? c.bubbleMine : c.bubbleOther, borderRadius: radius, padding: space(3.5), gap: 4,
              ...(mine ? { borderBottomRightRadius: isRTL() ? radius : 6, borderBottomLeftRadius: isRTL() ? 6 : radius } : { borderBottomLeftRadius: isRTL() ? radius : 6, borderBottomRightRadius: isRTL() ? 6 : radius, ...softShadow(c) }),
            }}>
              <Text style={{ color: fg, fontSize: 16 * k, fontFamily: FONT.regular, writingDirection: "auto" }}>{m.kind === "voice" ? `${t("voiceNoteUnavailable")}` : m.body}</Text>
              <Text style={{ color: fg, opacity: 0.6, fontSize: 11 * k, alignSelf: "flex-end" }}>{clock(m.created_at)}</Text>
            </Pressable>
          );
        }}
      />

      {blockedByMe ? (
        <View style={{ padding: space(4), paddingBottom: insets.bottom + space(2), alignItems: "center", gap: space(2) }}>
          <Txt muted>{t("youBlockedUser")}</Txt>
          <Button title={t("unblockUser")} variant="secondary" onPress={toggleBlock} style={{ paddingVertical: 8 }} />
        </View>
      ) : conv?.is_open === false ? (
        <View style={{ padding: space(4), paddingBottom: insets.bottom + space(2), alignItems: "center" }}><IconText icon="lock-closed-outline" muted>{t("conversationClosed")}</IconText></View>
      ) : (
        <Row style={{ padding: space(3), paddingBottom: insets.bottom + space(3), backgroundColor: c.bg }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t("typeMessage")}
            accessibilityLabel={t("typeMessage")}
            placeholderTextColor={c.muted}
            multiline
            maxLength={4000}
            style={{ flex: 1, color: c.text, backgroundColor: c.card, borderRadius: 24, ...softShadow(c), paddingHorizontal: space(4), paddingVertical: space(2.5), maxHeight: 120, fontSize: 16 * k, fontFamily: FONT.regular, textAlign: isRTL() ? "right" : "left" }}
          />
          <Pressable onPress={send} disabled={!text.trim() || sending} accessibilityRole="button" accessibilityLabel={t("send")} accessibilityState={{ disabled: !text.trim() || sending }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", opacity: text.trim() && !sending ? 1 : 0.4 }}>
            <Ionicons name="send" size={18} color={c.primaryText} style={{ transform: [{ scaleX: isRTL() ? -1 : 1 }] }} />
          </Pressable>
        </Row>
      )}
    </KeyboardAvoidingView>
  );
}
