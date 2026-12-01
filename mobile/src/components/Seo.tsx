import { useIsFocused } from "expo-router";
import { Platform } from "react-native";
import { absUrl, ldJson, OG_IMAGE, SITE_NAME } from "@/lib/seo";

type Json = Record<string, unknown>;

/**
 * <head> tags for a web page: title, description, canonical, Open Graph / Twitter card,
 * robots, plus JSON-LD. React 19 hoists <title>/<meta>/<link> into <head>, both in the
 * static export (each route's prerendered HTML) and on the client, where only the focused
 * screen renders them (stack screens below stay mounted). JSON-LD stays in the body, which
 * search engines accept. No-op on native.
 *
 * The site is Arabic-first and the language is chosen in the app (no per-language URLs),
 * so each page has one canonical URL and no hreflang alternates.
 */
export function Seo(props: {
  /** Page title without the site name ("" = site name only). */
  title: string;
  description?: string;
  /** App path for the canonical URL, e.g. "/symbols". Omit on noindex pages. */
  path?: string;
  noindex?: boolean;
  jsonLd?: Json | Json[];
  type?: "website" | "article";
  image?: string;
}) {
  if (Platform.OS !== "web") return null;
  return <SeoTags {...props} />;
}

function SeoTags({ title, description, path, noindex, jsonLd, type = "website", image = OG_IMAGE }: Parameters<typeof Seo>[0]) {
  const focused = useIsFocused();
  if (!focused) return null;
  const full = title ? `${title} | ${SITE_NAME}` : SITE_NAME;
  const url = path ? absUrl(path) : undefined;
  return (
    <>
      <title>{full}</title>
      {description ? <meta name="description" content={description} /> : null}
      <meta name="robots" content={noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large"} />
      {url && !noindex ? <link rel="canonical" href={url} /> : null}
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={full} />
      {description ? <meta property="og:description" content={description} /> : null}
      {url ? <meta property="og:url" content={url} /> : null}
      <meta property="og:image" content={image} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={SITE_NAME} />
      <meta property="og:locale" content="ar_SA" />
      <meta property="og:locale:alternate" content="en_US" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={full} />
      {description ? <meta name="twitter:description" content={description} /> : null}
      <meta name="twitter:image" content={image} />
      {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} /> : null}
    </>
  );
}
