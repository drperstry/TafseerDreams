import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack } from "expo-router";
import type { ReactNode } from "react";
import { Linking, Pressable, View } from "react-native";
import { Seo } from "@/components/Seo";
import { Card, Hero, Row, Screen, Txt } from "@/components/ui";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP } from "@/lib/config";
import { useHydrated } from "@/lib/hydrated";
import { clip } from "@/lib/seo";
import { getLocale, setLocale, t } from "@/lib/i18n";
import { LEGAL } from "@/lib/legal";
import { space, useTheme } from "@/lib/theme";

type DocKind = keyof typeof LEGAL;

/** Public pages linked from the store listings (no sign-in needed). */
const PUBLIC_PAGES = [
  { path: "/privacy", icon: "shield-checkmark-outline", label: "privacyPolicy" },
  { path: "/terms", icon: "document-text-outline", label: "termsOfUse" },
  { path: "/delete-account", icon: "trash-outline", label: "deleteAccountTitle" },
  { path: "/help", icon: "help-circle-outline", label: "helpTitle" },
] as const;

/** Public long-form page (privacy policy / terms of use / account deletion), readable without sign-in. */
export function LegalDoc({ kind, children }: { kind: DocKind; children?: ReactNode }) {
  const c = useTheme();
  const doc = LEGAL[kind][getLocale()];
  const self = kind === "deleteAccount" ? "/delete-account" : `/${kind}`;
  return (
    <Screen>
      <Stack.Screen options={{ title: doc.title }} />
      <Seo title={doc.title} description={clip(doc.intro)} path={self} />
      <Hero title={doc.title} subtitle={doc.updated}>
        <Txt size={14} style={{ color: c.heroText }}>{doc.intro}</Txt>
      </Hero>
      {children}
      {doc.sections.map((s) => (
        <Card key={s.h}>
          <Txt bold size={17} style={{ color: c.primary }}>{s.h}</Txt>
          {s.p.map((p, i) => <Txt key={i} selectable style={{ lineHeight: 24 }}>{p}</Txt>)}
        </Card>
      ))}
      <Txt muted size={13} style={{ textAlign: "center" }}>{t("legalQuestions")}</Txt>
      <PublicLinks exclude={self} />
      <View style={{ height: space(4) }} />
    </Screen>
  );
}

/** Footer links between the public pages, plus the language switch. */
export function PublicLinks({ exclude }: { exclude?: string }) {
  return (
    <Row style={{ justifyContent: "center", flexWrap: "wrap", gap: space(4) }}>
      {PUBLIC_PAGES.filter((p) => p.path !== exclude).map((p) => (
        <LegalLink key={p.path} icon={p.icon} text={t(p.label)} onPress={() => router.replace(p.path)} />
      ))}
      <LegalLink icon="globe-outline" text={t("language")} onPress={() => setLocale(getLocale() === "ar" ? "en" : "ar")} />
    </Row>
  );
}

/** Support contacts that work without an account (WhatsApp / email, when configured). */
export function SupportContacts() {
  if (!SUPPORT_WHATSAPP && !SUPPORT_EMAIL) return null;
  return (
    <Row style={{ justifyContent: "center", flexWrap: "wrap", gap: space(4) }}>
      {SUPPORT_WHATSAPP ? (
        <LegalLink icon="logo-whatsapp" text={t("helpWhatsapp")} onPress={() => Linking.openURL(`https://wa.me/${SUPPORT_WHATSAPP}`).catch(() => {})} />
      ) : null}
      {SUPPORT_EMAIL ? (
        <LegalLink icon="mail-outline" text={SUPPORT_EMAIL} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})} />
      ) : null}
    </Row>
  );
}

/** Small text link with an icon (sign-in footer, legal pages). */
export function LegalLink({ icon, text, onPress }: { icon: keyof typeof Ionicons.glyphMap; text: string; onPress: () => void }) {
  const c = useTheme();
  // The icon font is not loaded while the web build prerenders: draw the glyph after hydration
  // (same-size placeholder before), or the prerendered HTML would not match the browser.
  const hydrated = useHydrated();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={text} onPress={onPress} hitSlop={8} style={{ padding: space(1) }}>
      <Row gap={1}>
        {hydrated ? <Ionicons name={icon} size={16} color={c.primary} /> : <View style={{ width: 16, height: 16 }} />}
        <Txt size={13} style={{ color: c.primary }}>{text}</Txt>
      </Row>
    </Pressable>
  );
}
