import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Chip, Input, LoadError, Row, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { timeAgo, toLatinDigits } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { callFn, supabase } from "@/lib/supabase";

export default function Offers() {
  const { profile } = useAuth();
  const { features } = useFeatures();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [discount, setDiscount] = useState("");
  const [days, setDays] = useState(3);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("offers").select("*").eq("mofaser_id", profile!.id).order("created_at", { ascending: false }).limit(20);
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setHistory(data);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function send() {
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      const res = await callFn<{ followers: number }>("push", {
        action: "offer",
        title: title.trim(),
        message: body.trim(),
        discount_percent: discount ? Math.min(90, Math.max(1, parseInt(toLatinDigits(discount), 10) || 1)) : null,
        expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
      });
      Alert.alert(t("offerSent", { n: res.followers }));
      setTitle(""); setBody(""); setDiscount("");
      load();
    } catch (e: any) {
      Alert.alert(t("error"), t(dbErrorKey(e?.message)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Txt muted>{profile?.followers_count ?? 0} {t("followers")}</Txt>
      <Input label={t("offerTitle")} value={title} onChangeText={setTitle} maxLength={80} />
      <Input label={t("offerBody")} value={body} onChangeText={setBody} multiline maxLength={300} style={{ minHeight: 80 }} />
      <Input label={t("discount")} value={discount} onChangeText={setDiscount} keyboardType="number-pad" />
      <Row>{[1, 3, 7].map((d) => <Chip key={d} text={t("days", { n: d })} selected={days === d} onPress={() => setDays(d)} />)}</Row>
      {features.offers ? <Button title={t("sendOffer")} icon="megaphone-outline" onPress={send} loading={busy} /> : <Txt muted>{t("featureOff")}</Txt>}
      <LoadError error={loadError} onRetry={load} />
      {history.map((o) => (
        <Card key={o.id}>
          <Txt bold>{o.title}{o.discount_percent ? ` · ${o.discount_percent}%` : ""}</Txt>
          <Txt muted size={13}>{o.body}</Txt>
          <Txt muted size={12}>{o.recipients} · {timeAgo(o.created_at)}</Txt>
        </Card>
      ))}
    </Screen>
  );
}
