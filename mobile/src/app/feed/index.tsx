import { Seo } from "@/components/Seo";
import { FeedList } from "@/components/feed";
import { t } from "@/lib/i18n";
import { breadcrumbLd, SITE_NAME } from "@/lib/seo";

export default function FeedScreen() {
  return (
    <>
      <Seo
        title={t("seoFeedTitle")}
        description={t("seoFeedDesc")}
        path="/feed"
        jsonLd={breadcrumbLd([{ name: SITE_NAME, path: "/" }, { name: t("feedTitle"), path: "/feed" }])}
      />
      <FeedList showHero />
    </>
  );
}
