import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { Button, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { categoryLabel, COMPLAINT_CATEGORIES } from "@/lib/complaints";
import { useFeatures } from "@/lib/features";
import { t } from "@/lib/i18n";
import { normalizePhone } from "@/lib/phone";
import { supabase } from "@/lib/supabase";

export default function NewComplaint() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { features } = useFeatures();
  const [category, setCategory] = useState<string>(orderId ? "interpretation" : "other");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [busy, setBusy] = useState(false);

  // Prefill with the verified sign-in phone, if any.
  useEffect(() => { supabase.rpc("my_phone").then(({ data }) => { if (data) setWhatsapp(data as string); }); }, []);

  async function submit() {
    if (!subject.trim() || details.trim().length < 5) return Alert.alert(t("error"), t("complaintRequired"));
    const phone = whatsapp.trim() ? normalizePhone(whatsapp) : null;
    if (whatsapp.trim() && !phone) return Alert.alert(t("error"), t("phoneInvalid"));
    setBusy(true);
    const { data, error } = await supabase.rpc("open_complaint", {
      category, subject: subject.trim(), details: details.trim(), order_id: orderId || null, whatsapp: phone,
    });
    setBusy(false);
    if (error) return Alert.alert(t("error"), error.message);
    router.replace(`/complaints/${data}`);
  }

  return (
    <Screen>
      <Txt muted size={13}>{t("complaintCategory")}</Txt>
      <Row style={{ flexWrap: "wrap" }}>
        {COMPLAINT_CATEGORIES.map((c) => <Chip key={c} text={categoryLabel(c)} selected={category === c} onPress={() => setCategory(c)} />)}
      </Row>
      <Input label={t("complaintSubject")} value={subject} onChangeText={setSubject} maxLength={160} />
      <Input label={t("complaintDetails")} value={details} onChangeText={setDetails} multiline maxLength={4000} style={{ minHeight: 120 }} />
      <Input label={t("whatsappNumber")} value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" placeholder="05XXXXXXXX / +44…"
        style={{ textAlign: "left", writingDirection: "ltr" }} />
      <Txt muted size={12}>{t("whatsappUpdatesHint")}</Txt>
      {features.complaints ? <Button title={t("send")} onPress={submit} loading={busy} /> : <Txt muted>{t("featureOff")}</Txt>}
    </Screen>
  );
}
