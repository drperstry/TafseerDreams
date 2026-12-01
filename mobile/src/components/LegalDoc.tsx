import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack } from "expo-router";
import { Pressable, View } from "react-native";
import { Seo } from "@/components/Seo";
import { Card, Hero, Row, Screen, Txt } from "@/components/ui";
import { clip } from "@/lib/seo";
import { getLocale, setLocale, t } from "@/lib/i18n";
import { LEGAL } from "@/lib/legal";
import { space, useTheme } from "@/lib/theme";

/** Public long-form page (privacy policy / terms of use), readable without sign-in. */
export function LegalDoc({ kind }: { kind: "privacy" | "terms" }) {
  const c = useTheme();
  const doc = LEGAL[kind][getLocale()];
  const other = kind === "privacy" ? "terms" : "privacy";
  return (
    <Screen>
      <Stack.Screen options={{ title: doc.title }} />
      <Seo title={doc.title} description={clip(doc.intro)} path={`/${kind}`} />
      <Hero title={doc.title} subtitle={doc.updated}>
        <Txt size={14} style={{ color: c.heroText }}>{doc.intro}</Txt>
      </Hero>
      {doc.sections.map((s) => (
        <Card key={s.h}>
          <Txt bold size={17} style={{ color: c.primary }}>{s.h}</Txt>
          {s.p.map((p, i) => <Txt key={i} selectable style={{ lineHeight: 24 }}>{p}</Txt>)}
        </Card>
      ))}
      <Txt muted size={13} style={{ textAlign: "center" }}>{t("legalQuestions")}</Txt>
      <Row style={{ justifyContent: "center", flexWrap: "wrap", gap: space(4) }}>
        <LegalLink icon={other === "privacy" ? "shield-checkmark-outline" : "document-text-outline"}
          text={t(other === "privacy" ? "privacyPolicy" : "termsOfUse")} onPress={() => router.replace(`/${other}`)} />
        <LegalLink icon="globe-outline" text={t("language")} onPress={() => setLocale(getLocale() === "ar" ? "en" : "ar")} />
      </Row>
      <View style={{ height: space(4) }} />
    </Screen>
  );
}

/** Small text link with an icon (sign-in footer, legal pages). */
export function LegalLink({ icon, text, onPress }: { icon: keyof typeof Ionicons.glyphMap; text: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={text} onPress={onPress} hitSlop={8} style={{ padding: space(1) }}>
      <Row gap={1}>
        <Ionicons name={icon} size={16} color={c.primary} />
        <Txt size={13} style={{ color: c.primary }}>{text}</Txt>
      </Row>
    </Pressable>
  );
}
