import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Share, View } from "react-native";
import { Seo } from "@/components/Seo";
import { Badge, Button, Card, Empty, Row, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { absUrl, breadcrumbLd, clip, SITE_NAME } from "@/lib/seo";
import { supabase } from "@/lib/supabase";
import { symbolText, type DreamSymbol } from "@/lib/symbols";
import { space, useTheme } from "@/lib/theme";

export default function SymbolScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile } = useAuth();
  const c = useTheme();
  const [s, setS] = useState<DreamSymbol | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    supabase.from("dream_symbols").select("*").eq("id", id).maybeSingle()
      .then(({ data }) => { setS(data as DreamSymbol | null); setLoaded(true); });
  }, [id]);

  if (!s) {
    return (
      <Screen>
        <Seo title={t("symbolsTitle")} description={t("seoSymbolsDesc")} noindex={loaded} />
        {loaded ? <Empty text={t("symbolsNoResults")} /> : <Txt muted>…</Txt>}
      </Screen>
    );
  }
  const { name, meaning } = symbolText(s);
  const other = getLocale() === "en" ? s.name_ar : s.name_en;
  const path = `/symbols/${s.id}`;

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <Seo
        title={t("seoSymbolTitle", { name })}
        description={clip(meaning)}
        path={path}
        type="article"
        noindex={!s.published}
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "DefinedTerm",
            name: s.name_ar,
            ...(s.name_en ? { alternateName: s.name_en } : {}),
            description: s.meaning_ar,
            inLanguage: "ar",
            url: absUrl(path),
            inDefinedTermSet: { "@type": "DefinedTermSet", name: t("symbolsTitle"), url: absUrl("/symbols") },
          },
          breadcrumbLd([{ name: SITE_NAME, path: "/" }, { name: t("symbolsTitle"), path: "/symbols" }, { name, path }]),
        ]}
      />
      <Card>
        <Row gap={3}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
            <Txt bold size={22} style={{ color: c.primary }}>{s.letter}</Txt>
          </View>
          <View style={{ flex: 1, gap: space(1) }}>
            <Txt bold size={22} accessibilityRole="header">{name}</Txt>
            {other ? <Txt muted>{other}</Txt> : null}
          </View>
          {!s.published ? <Badge text={t("symbolDraft")} tone="accent" /> : null}
        </Row>
      </Card>
      <Card>
        <Txt size={17} selectable style={{ lineHeight: 28 }}>{meaning}</Txt>
      </Card>
      <Button title={t("share")} variant="secondary" onPress={() => Share.share({ message: `${t("symbolsTitle")}: ${name}\n\n${meaning}` })} />
      {profile?.role === "admin" ? (
        <Button title={t("edit")} variant="ghost" onPress={() => router.push({ pathname: "/admin/symbol", params: { id: s.id } })} />
      ) : (
        // Signed out: the request flow starts at sign-in.
        <Button title={session ? t("symbolsAskInterpreter") : t("signInToAsk")} onPress={() => router.navigate(session ? "/" : "/sign-in")} />
      )}
      <Txt muted size={12} style={{ textAlign: "center" }}>{t("symbolsDisclaimer")}</Txt>
    </Screen>
  );
}
