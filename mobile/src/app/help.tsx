import { router, Stack } from "expo-router";
import { View } from "react-native";
import { PublicLinks, SupportContacts } from "@/components/LegalDoc";
import { Button, Card, Hero, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { t, type TKey } from "@/lib/i18n";
import { space, useTheme } from "@/lib/theme";

const FAQ: [TKey, TKey][] = [
  ["faq1q", "faq1a"], ["faq2q", "faq2a"], ["faq3q", "faq3a"],
  ["helpFaqPayQ", "helpFaqPayA"], ["helpFaqSafetyQ", "helpFaqSafetyA"], ["helpFaqDeleteQ", "helpFaqDeleteA"],
];

// Public route (/help): the support URL for both stores. FAQ, how to reach support, legal links.
export default function Help() {
  const c = useTheme();
  const { session } = useAuth();
  return (
    <Screen>
      <Stack.Screen options={{ title: t("helpTitle") }} />
      <Hero title={t("helpTitle")} subtitle={t("helpSubtitle")} />
      {FAQ.map(([q, a]) => (
        <Card key={q}>
          <Txt bold style={{ color: c.primary }}>{t(q)}</Txt>
          <Txt selectable style={{ lineHeight: 24 }}>{t(a)}</Txt>
        </Card>
      ))}
      <Card>
        <Txt bold size={17} style={{ color: c.primary }}>{t("helpContactTitle")}</Txt>
        <Txt style={{ lineHeight: 24 }}>{t("helpContactBody")}</Txt>
        <Button title={session ? t("support") : t("helpSignInForSupport")} variant="secondary"
          onPress={() => (session ? router.push("/support") : router.replace("/"))} />
        <SupportContacts />
      </Card>
      <PublicLinks exclude="/help" />
      <View style={{ height: space(4) }} />
    </Screen>
  );
}
