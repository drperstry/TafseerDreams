import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable } from "react-native";
import { Badge, Button, Card, Chip, Empty, Input, LoadError, Row, Screen, Toggle, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { dateTime, toLatinDigits } from "@/lib/format";
import { getLocale, t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { weeklyTimes } from "@/lib/weekly-times";

const REPEAT_WEEKS = 4;

type Slot = { id: string; starts_at: string; order_id: string | null };

function nextDays(n: number): Date[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: n }, (_, i) => new Date(today.getTime() + i * 86_400_000));
}

function showError(message: string) {
  Alert.alert(t("error"), t(dbErrorKey(message)));
}

/** Interpreter publishes the times they are free for a live call; dreamers book them. */
export default function CallSlots() {
  const { profile } = useAuth();
  const c = useTheme();
  const days = nextDays(14);
  const [day, setDay] = useState(1);
  const [time, setTime] = useState("");
  const [weekly, setWeekly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("call_slots").select("id, starts_at, order_id")
      .eq("mofaser_id", profile!.id).gt("starts_at", new Date().toISOString()).order("starts_at");
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setSlots(data);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function add() {
    const m = /^(\d{1,2}):(\d{2})$/.exec(toLatinDigits(time.trim()));
    const at = new Date(days[day]);
    if (m) at.setHours(Number(m[1]), Number(m[2]));
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || at.getTime() <= Date.now()) return Alert.alert(t("invalidTime"));
    setBusy(true);
    // One insert; times that already exist are skipped, and only the added ones come back.
    const times = weeklyTimes(at, weekly ? REPEAT_WEEKS : 1);
    const { data, error } = await supabase.from("call_slots")
      .upsert(times.map((d) => ({ mofaser_id: profile!.id, starts_at: d.toISOString() })),
        { onConflict: "mofaser_id,starts_at", ignoreDuplicates: true })
      .select("id");
    setBusy(false);
    if (error) return showError(error.message);
    const added = data?.length ?? 0;
    if (added === 0) Alert.alert(t("slotExists"));
    else if (added < times.length) Alert.alert(t("slotsSomeExisted", { added, total: times.length }));
    setTime("");
    load();
  }

  async function remove(id: string) {
    const { error } = await supabase.from("call_slots").delete().eq("id", id);
    if (error) showError(error.message);
    load();
  }

  function release(id: string) {
    Alert.alert(t("releaseSlot"), t("releaseSlotBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("confirm"), style: "destructive", onPress: async () => {
        const { error } = await supabase.rpc("release_call_slot", { sid: id });
        if (error) showError(error.message);
        load();
      } },
    ]);
  }

  const fmt = new Intl.DateTimeFormat(getLocale() === "ar" ? "ar-SA-u-nu-latn" : "en-US", { weekday: "short", day: "numeric" });
  return (
    <Screen>
      <Txt muted>{t("callSlotsHint")}</Txt>
      <Row style={{ flexWrap: "wrap" }}>
        {days.map((d, i) => <Chip key={i} text={fmt.format(d)} selected={day === i} onPress={() => setDay(i)} />)}
      </Row>
      <Input label={t("slotTime")} value={time} onChangeText={setTime} placeholder="21:30" keyboardType="numbers-and-punctuation" maxLength={5} />
      <Row style={{ justifyContent: "space-between" }}>
        <Txt style={{ flex: 1 }}>{t("slotWeekly")}</Txt>
        <Toggle value={weekly} onValueChange={setWeekly} accessibilityLabel={t("slotWeekly")} />
      </Row>
      <Button title={t("addSlot")} onPress={add} loading={busy} />
      <LoadError error={loadError} onRetry={load} />
      {slots.length === 0 && !loadError ? <Empty text={t("noSlots")} /> : null}
      {slots.map((s) => (
        <Card key={s.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold>{dateTime(s.starts_at)}</Txt>
            <Row>
              <Badge text={s.order_id ? t("slotBooked") : t("slotOpen")} tone={s.order_id ? "accent" : "success"} />
              <Pressable onPress={() => (s.order_id ? release(s.id) : remove(s.id))} hitSlop={10}
                accessibilityRole="button" accessibilityLabel={t(s.order_id ? "releaseSlot" : "cancel")}>
                <Ionicons name={s.order_id ? "close-circle-outline" : "trash-outline"} size={20} color={c.danger} />
              </Pressable>
            </Row>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
