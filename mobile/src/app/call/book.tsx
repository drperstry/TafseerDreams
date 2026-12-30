import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { Card, Empty, LoadError, Loading, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { dateTime } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { loadCallTimes, type CallTimes } from "@/lib/order-steps";
import { supabase } from "@/lib/supabase";

/** Dreamer with a paid voice_call order picks one of the interpreter's open times. */
export default function BookCall() {
  const { order, mofaser } = useLocalSearchParams<{ order: string; mofaser: string }>();
  const [slots, setSlots] = useState<CallTimes["slots"] | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [dueAt, setDueAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await loadCallTimes(order, mofaser);
      setLoadError(null);
      setSlots(d.slots);
      setDueAt(d.dueAt);
    } catch (e) {
      setLoadError(dbErrorKey((e as Error)?.message)); // keep what is on screen
    }
  }, [order, mofaser]);

  useEffect(() => { load(); }, [load]);

  async function book(sid: string) {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("book_call_slot", { oid: order, sid });
    setBusy(false);
    if (error) {
      const key = dbErrorKey(error.message);
      Alert.alert(t("error"), t(key));
      if (key === "slotErrTaken") load(); // someone else booked it: show what is still open
      return;
    }
    Alert.alert(t("callBooked"));
    router.back();
  }

  if (!slots && !loadError) return <Loading />;
  return (
    <Screen>
      <LoadError error={loadError} onRetry={load} />
      {slots?.length === 0 && !loadError ? <Empty text={t("noSlots")} /> : null}
      {slots?.map((s) => (
        <Card key={s.id} onPress={() => book(s.id)}>
          <Txt bold>{dateTime(s.starts_at)}</Txt>
          {dueAt && new Date(s.starts_at) > new Date(dueAt) ? <Txt muted size={12}>{t("callExtendsDue")}</Txt> : null}
        </Card>
      ))}
    </Screen>
  );
}
