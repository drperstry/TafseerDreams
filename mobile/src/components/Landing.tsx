import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, type Href } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View, type ViewStyle } from "react-native";
import { Seo } from "@/components/Seo";
import { Card, Row, Txt } from "@/components/ui";
import { useFeatures } from "@/lib/features";
import { FONT } from "@/lib/fonts";
import { useFontScale } from "@/lib/fontScale";
import { getLocale, setLocale, t, type TKey } from "@/lib/i18n";
import {
  APP_STORE_URL, PLAY_STORE_URL, faqLd, mobileAppLd, organizationLd, websiteLd,
} from "@/lib/seo";
import { radius, softShadow, space, useTheme } from "@/lib/theme";

type IconName = keyof typeof Ionicons.glyphMap;
const MAX_W = 1040;
const FAQ: [TKey, TKey][] = [["faq1q", "faq1a"], ["faq2q", "faq2a"], ["landFaq4q", "landFaq4a"], ["landFaq5q", "landFaq5a"], ["faq3q", "faq3a"]];

/** Heading with a real level (h1/h2/h3 on the web) for search engines and screen readers. */
function Heading({ level, size, children, style }: { level: 1 | 2 | 3; size: number; children: ReactNode; style?: object }) {
  const c = useTheme();
  const k = useFontScale();
  return (
    <Text role="heading" {...({ "aria-level": level } as object)}
      style={[{ color: c.text, fontFamily: FONT.bold, fontSize: size * k, lineHeight: size * k * 1.4, textAlign: "center" }, style]}>
      {children}
    </Text>
  );
}

/** A crawlable link (<a href> on the web) styled as a button. */
function LinkButton({ href, title, icon, variant = "primary", label, id }: {
  href: Href; title: string; icon?: IconName; variant?: "primary" | "secondary"; label?: string; id?: string;
}) {
  const c = useTheme();
  const k = useFontScale();
  const fg = variant === "primary" ? c.primaryText : c.primary;
  return (
    <Link href={href} asChild>
      {/* Link's Slot passes only plain styles through (no pressed-state function). */}
      <Pressable id={id} accessibilityLabel={label} style={{
        backgroundColor: variant === "primary" ? c.primary : c.primarySoft, borderRadius: 999,
        paddingVertical: space(3.5), paddingHorizontal: space(6), flexDirection: "row", alignItems: "center", gap: space(2),
      }}>
        {icon ? <Ionicons name={icon} size={18 * k} color={fg} accessibilityElementsHidden importantForAccessibility="no" /> : null}
        <Text style={{ color: fg, fontFamily: FONT.bold, fontSize: 16 * k }}>{title}</Text>
      </Pressable>
    </Link>
  );
}

function Section({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ width: "100%", maxWidth: MAX_W, alignSelf: "center", paddingHorizontal: space(4), gap: space(4) }, style]}>{children}</View>;
}

function Feature({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  const c = useTheme();
  return (
    <Card style={{ flexGrow: 1, flexBasis: 280, maxWidth: "100%" }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={24} color={c.primary} accessibilityElementsHidden importantForAccessibility="no" />
      </View>
      <Heading level={3} size={17} style={{ textAlign: "auto" }}>{title}</Heading>
      <Txt muted style={{ lineHeight: 24 }}>{body}</Txt>
    </Card>
  );
}

function Step({ n, title, body }: { n: number; title: string; body: string }) {
  const c = useTheme();
  return (
    <Card style={{ flexGrow: 1, flexBasis: 260, maxWidth: "100%", alignItems: "center" }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.primary, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: c.primaryText, fontFamily: FONT.bold, fontSize: 18 }}>{n}</Text>
      </View>
      <Heading level={3} size={17}>{title}</Heading>
      <Txt muted style={{ textAlign: "center", lineHeight: 24 }}>{body}</Txt>
    </Card>
  );
}

function StoreBadge({ icon, store, url }: { icon: IconName; store: string; url: string }) {
  const c = useTheme();
  const inner = (
    <>
      <Ionicons name={icon} size={26} color={c.text} accessibilityElementsHidden importantForAccessibility="no" />
      <View>
        <Txt muted size={11}>{url ? t("landGetOn") : t("landSoon")}</Txt>
        <Txt bold size={16}>{store}</Txt>
      </View>
    </>
  );
  const style: ViewStyle = {
    flexDirection: "row", alignItems: "center", gap: space(2.5), paddingVertical: space(2.5), paddingHorizontal: space(5),
    borderRadius: 14, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.card, minWidth: 180,
  };
  if (!url) return <View style={style} accessibilityLabel={`${store} — ${t("landSoon")}`}>{inner}</View>;
  return (
    <Link href={url as Href} asChild target="_blank" rel="noopener">
      <Pressable style={style} accessibilityLabel={store}>{inner}</Pressable>
    </Link>
  );
}

/** Header button on public pages for signed-out web visitors: back to the home page. */
export function WebHomeLink() {
  const c = useTheme();
  return (
    <Link href="/" asChild>
      <Pressable accessibilityLabel={t("home")} style={{ marginHorizontal: space(4), width: 40, height: 40, borderRadius: 20, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="home-outline" size={20} color={c.primary} />
      </Pressable>
    </Link>
  );
}

function FooterLink({ href, text }: { href: Href; text: string }) {
  const c = useTheme();
  return (
    <Link href={href} style={{ color: c.muted, fontFamily: FONT.regular, fontSize: 14, paddingVertical: space(1.5) }}>{text}</Link>
  );
}

/** Signed-out home page of the web build (`/`). Native apps open sign-in instead. */
export function Landing() {
  const c = useTheme();
  const { features } = useFeatures();
  const faq = FAQ.map(([q, a]) => ({ q: t(q), a: t(a) }));
  const description = t("seoHomeDesc");

  const feats: { icon: IconName; title: TKey; body: TKey; on: boolean }[] = [
    { icon: "shield-checkmark-outline", title: "landFeatPrivacyT", body: "landFeatPrivacyB", on: true },
    { icon: "time-outline", title: "landFeatRefundT", body: "landFeatRefundB", on: true },
    { icon: "flash-outline", title: "landFeatSpeedT", body: "landFeatSpeedB", on: features.speed_tiers || features.express },
    { icon: "call-outline", title: "landFeatCallsT", body: "landFeatCallsB", on: features.voice_calls },
    { icon: "book-outline", title: "landFeatSymbolsT", body: "landFeatSymbolsB", on: features.symbols },
    { icon: "ribbon-outline", title: "landFeatStoriesT", body: "landFeatStoriesB", on: features.fulfilled_stories },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: space(8), gap: space(10) }}>
      <Seo
        title={t("seoHomeTitle")}
        description={description}
        path="/"
        jsonLd={[organizationLd(), websiteLd(), mobileAppLd(description), faqLd(faq)]}
      />

      {/* Top bar. Phone widths: `#land-*` rules in app/+html.tsx (CSS, so the prerendered page is right
          before hydration); wraps to a second line when it still doesn't fit (320px, large text). */}
      <Section style={{ paddingTop: space(4) }}>
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <Row gap={2}>
            <img src="/icons/icon.svg" width={36} height={36} alt="" style={{ borderRadius: 9 }} />
            <Txt bold size={18}>{t("brandName")}</Txt>
          </Row>
          <Row gap={2}>
            <Pressable onPress={() => setLocale(getLocale() === "ar" ? "en" : "ar")} accessibilityRole="button" accessibilityLabel={t("language")}
              style={{ padding: space(2.5), flexDirection: "row", alignItems: "center", gap: space(1) }}>
              <Ionicons name="globe-outline" size={18} color={c.primary} />
              <View id="land-lang-text"><Txt size={14}>{t("language")}</Txt></View>
            </Pressable>
            <LinkButton href="/sign-in" title={t("signIn")} variant="secondary" id="land-signin" />
          </Row>
        </Row>
      </Section>

      {/* Hero */}
      <Section>
        <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ borderRadius: 32, paddingVertical: space(10), paddingHorizontal: space(5), alignItems: "center", gap: space(4) }}>
          <View style={{ borderRadius: 30, ...softShadow(c) }}>
            <img src="/icons/icon.svg" width={112} height={112} alt={t("brandName")} style={{ borderRadius: 26, display: "block" }}
              {...({ fetchpriority: "high" } as object)} />
          </View>
          <Heading level={1} size={30} style={{ color: c.heroText, maxWidth: 680 }}>{t("landTitle")}</Heading>
          <Txt size={17} style={{ color: c.heroText, opacity: 0.9, textAlign: "center", maxWidth: 620, lineHeight: 28 }}>{t("landSubtitle")}</Txt>
          <Row style={{ flexWrap: "wrap", justifyContent: "center", gap: space(3) }}>
            <LinkButton href="/sign-in" title={t("landCta")} icon="create-outline" />
            {features.symbols ? <LinkButton href="/symbols" title={t("landBrowseSymbols")} icon="book-outline" variant="secondary" /> : null}
          </Row>
        </LinearGradient>
      </Section>

      {/* How it works */}
      <Section>
        <Heading level={2} size={24}>{t("landHowTitle")}</Heading>
        <Row style={{ flexWrap: "wrap", alignItems: "stretch", gap: space(3) }}>
          <Step n={1} title={t("landStep1T")} body={t("landStep1B")} />
          <Step n={2} title={t("landStep2T")} body={t("landStep2B")} />
          <Step n={3} title={t("landStep3T")} body={t("landStep3B")} />
        </Row>
      </Section>

      {/* Features */}
      <Section>
        <Heading level={2} size={24}>{t("landFeaturesTitle")}</Heading>
        <Row style={{ flexWrap: "wrap", alignItems: "stretch", gap: space(3) }}>
          {feats.filter((f) => f.on).map((f) => <Feature key={f.title} icon={f.icon} title={t(f.title)} body={t(f.body)} />)}
        </Row>
      </Section>

      {/* Free content */}
      {features.symbols || features.public_feed ? (
        <Section>
          <Heading level={2} size={24}>{t("landFreeTitle")}</Heading>
          <Row style={{ flexWrap: "wrap", alignItems: "stretch", gap: space(3) }}>
            {features.symbols ? (
              <Card style={{ flexGrow: 1, flexBasis: 300, maxWidth: "100%" }}>
                <Heading level={3} size={18} style={{ textAlign: "auto" }}>{t("symbolsTitle")}</Heading>
                <Txt muted style={{ lineHeight: 24 }}>{t("symbolsSubtitle")}</Txt>
                <View style={{ alignItems: "flex-start" }}><LinkButton href="/symbols" title={t("landOpenSymbols")} variant="secondary" /></View>
              </Card>
            ) : null}
            {features.public_feed ? (
              <Card style={{ flexGrow: 1, flexBasis: 300, maxWidth: "100%" }}>
                <Heading level={3} size={18} style={{ textAlign: "auto" }}>{t("feedTitle")}</Heading>
                <Txt muted style={{ lineHeight: 24 }}>{t("feedSubtitle")}</Txt>
                <View style={{ alignItems: "flex-start" }}><LinkButton href="/feed" title={t("landOpenFeed")} variant="secondary" /></View>
              </Card>
            ) : null}
          </Row>
        </Section>
      ) : null}

      {/* Apps */}
      <Section style={{ alignItems: "center" }}>
        <Heading level={2} size={24}>{t("landGetApp")}</Heading>
        <Txt muted style={{ textAlign: "center" }}>{t("landGetAppBody")}</Txt>
        <Row style={{ flexWrap: "wrap", justifyContent: "center", gap: space(3) }}>
          <StoreBadge icon="logo-apple" store="App Store" url={APP_STORE_URL} />
          <StoreBadge icon="logo-google-playstore" store="Google Play" url={PLAY_STORE_URL} />
        </Row>
      </Section>

      {/* FAQ */}
      <Section>
        <Heading level={2} size={24}>{t("landFaqTitle")}</Heading>
        {faq.map((f) => (
          <Card key={f.q}>
            <Heading level={3} size={16} style={{ textAlign: "auto" }}>{f.q}</Heading>
            <Txt muted style={{ lineHeight: 24 }}>{f.a}</Txt>
          </Card>
        ))}
      </Section>

      {/* Footer */}
      <Section style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space(6), alignItems: "center" }}>
        <View role="navigation" aria-label={t("landFooterNav")}
          style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: space(5) }}>
          {features.symbols ? <FooterLink href="/symbols" text={t("symbolsTitle")} /> : null}
          {features.public_feed ? <FooterLink href="/feed" text={t("feedTitle")} /> : null}
          <FooterLink href="/privacy" text={t("privacyPolicy")} />
          <FooterLink href="/terms" text={t("termsOfUse")} />
          <FooterLink href={"/help" as Href} text={t("landHelp")} />
          <FooterLink href={"/delete-account" as Href} text={t("deleteAccount")} />
        </View>
        <Txt muted size={13}>{t("landRights", { y: new Date().getFullYear() })}</Txt>
      </Section>
      <View style={{ height: radius }} />
    </ScrollView>
  );
}
