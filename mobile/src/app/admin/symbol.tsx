import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Switch } from "react-native";
import { Button, Card, Input, Row, Screen, Txt } from "@/components/ui";
import { toLatinDigits } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { DreamSymbol } from "@/lib/symbols";

/** Admin: create / edit / publish / delete one dream symbol. */
export default function AdminSymbolEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [meaningAr, setMeaningAr] = useState("");
  const [meaningEn, setMeaningEn] = useState("");
  const [sort, setSort] = useState("0");
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    supabase.from("dream_symbols").select("*").eq("id", id).single().then(({ data }) => {
      const s = data as DreamSymbol | null;
      if (!s) return;
      setNameAr(s.name_ar); setNameEn(s.name_en ?? ""); setMeaningAr(s.meaning_ar); setMeaningEn(s.meaning_en ?? "");
      setSort(String(s.sort)); setPublished(s.published);
    });
  }, [id]);

  async function save() {
    if (busy) return;
    if (!nameAr.trim() || !meaningAr.trim()) return Alert.alert(t("error"), t("symbolRequired"));
    const row = {
      name_ar: nameAr.trim(), name_en: nameEn.trim() || null,
      meaning_ar: meaningAr.trim(), meaning_en: meaningEn.trim() || null,
      sort: parseInt(toLatinDigits(sort), 10) || 0, published,
    };
    setBusy(true);
    const { error } = id
      ? await supabase.from("dream_symbols").update(row).eq("id", id)
      : await supabase.from("dream_symbols").insert(row);
    setBusy(false);
    if (error) return Alert.alert(t("error"), error.message);
    router.back();
  }

  function remove() {
    Alert.alert(t("symbolDelete"), t("symbolDeleteConfirm"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("symbolDelete"), style: "destructive", onPress: async () => {
        const { error } = await supabase.from("dream_symbols").delete().eq("id", id!);
        if (error) return Alert.alert(t("error"), error.message);
        router.back();
      } },
    ]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? t("edit") : t("symbolAdd") }} />
      <Input label={t("symbolNameAr")} value={nameAr} onChangeText={setNameAr} maxLength={80} />
      <Input label={`${t("symbolNameEn")} (${t("optional")})`} value={nameEn} onChangeText={setNameEn} maxLength={80} />
      <Input label={t("symbolMeaningAr")} value={meaningAr} onChangeText={setMeaningAr} multiline maxLength={5000} />
      <Input label={`${t("symbolMeaningEn")} (${t("optional")})`} value={meaningEn} onChangeText={setMeaningEn} multiline maxLength={5000} />
      <Input label={t("symbolSort")} value={sort} onChangeText={setSort} keyboardType="number-pad" maxLength={5} />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt style={{ flex: 1 }}>{t("symbolPublished")}</Txt>
          <Switch value={published} onValueChange={setPublished} accessibilityLabel={t("symbolPublished")} />
        </Row>
      </Card>
      <Button title={t("save")} onPress={save} loading={busy} />
      {id ? <Button title={t("symbolDelete")} variant="danger" onPress={remove} /> : null}
    </Screen>
  );
}
