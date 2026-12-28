import { router } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { LegalLink } from "@/components/LegalDoc";
import { Button, Card, Hero, Row, Screen, Toggle, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { t } from "@/lib/i18n";
import { unregisterPush } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { space } from "@/lib/theme";

/** First sign-in: one confirmation (18+ and Terms), stored once as profiles.terms_accepted_at. */
export default function AcceptTerms() {
  const { refreshProfile } = useAuth();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);

  async function accept() {
    if (!agree) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("accept_terms");
      if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
      await refreshProfile();
      router.replace("/");
    } catch {
      Alert.alert(t("error"), t("networkError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Hero title={t("termsGateTitle")} subtitle={t("termsGateBody")} />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt style={{ flex: 1 }}>{t("termsGateConfirm")}</Txt>
          <Toggle value={agree} onValueChange={setAgree} accessibilityLabel={t("termsGateConfirm")} />
        </Row>
      </Card>
      <Row style={{ justifyContent: "center", flexWrap: "wrap", gap: space(4) }}>
        <LegalLink icon="document-text-outline" text={t("termsOfUse")} onPress={() => router.push("/terms")} />
        <LegalLink icon="shield-checkmark-outline" text={t("privacyPolicy")} onPress={() => router.push("/privacy")} />
      </Row>
      <Button title={t("termsGateContinue")} onPress={accept} loading={busy} disabled={!agree} />
      <Button title={t("signOut")} variant="ghost" onPress={async () => { await unregisterPush().catch(() => {}); await supabase.auth.signOut(); }} />
    </Screen>
  );
}
