import { useLocalSearchParams } from "expo-router";
import { Seo } from "@/components/Seo";
import { SymbolsList } from "@/components/symbols";
import { t } from "@/lib/i18n";
import { breadcrumbLd, SITE_NAME } from "@/lib/seo";

export default function SymbolsScreen() {
  // `?q=` comes from the site search box in Google (WebSite SearchAction) and shared links.
  const { q } = useLocalSearchParams<{ q?: string }>();
  return (
    <>
      <Seo
        title={t("seoSymbolsTitle")}
        description={t("seoSymbolsDesc")}
        path="/symbols"
        jsonLd={breadcrumbLd([{ name: SITE_NAME, path: "/" }, { name: t("symbolsTitle"), path: "/symbols" }])}
      />
      <SymbolsList initialQuery={typeof q === "string" ? q : ""} />
    </>
  );
}
