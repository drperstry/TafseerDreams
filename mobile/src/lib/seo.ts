// Search-engine helpers for the web build (static export on Vercel).
// The site URL comes from EXPO_PUBLIC_SITE_URL (no trailing slash); see mobile/store/SEO.md.

export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || "https://rumooz.app").replace(/\/+$/, "");
export const SITE_NAME = "رموز الرؤى";
export const SITE_NAME_EN = "Rumooz Al-Ruaa";
/** Optional Google Search Console verification token (content of the meta tag). */
export const GOOGLE_SITE_VERIFICATION = process.env.EXPO_PUBLIC_GOOGLE_SITE_VERIFICATION ?? "";
export const OG_IMAGE = `${SITE_URL}/og/og-default.jpg`;
export const LOGO_URL = `${SITE_URL}/icons/icon-512.png`;
/** Store links (empty until the apps are published). */
export const APP_STORE_URL = process.env.EXPO_PUBLIC_APP_STORE_URL ?? "";
export const PLAY_STORE_URL = process.env.EXPO_PUBLIC_PLAY_STORE_URL ?? "";

/** Absolute canonical URL for an app path. */
export const absUrl = (path: string) => SITE_URL + (path === "/" ? "/" : path.replace(/\/+$/, ""));

/**
 * Routes anyone may open (and search engines may index). Everything else needs a
 * session and is `noindex` + disallowed in public/robots.txt.
 */
const PUBLIC = /^\/(?:$|sign-in$|verify$|privacy$|terms$|help$|delete-account$|auth-callback$|symbols(?:\/[^/]+)?$|feed(?:\/[^/]+)?$|mofaser\/[^/]+$)/;
export const isPublicPath = (pathname: string) => PUBLIC.test(pathname || "/");

/** Sign-in pages are public but not worth indexing. */
export const isIndexablePath = (pathname: string) => isPublicPath(pathname) && !/^\/(?:sign-in|verify|auth-callback)$/.test(pathname);

/** Trim to a meta description (≤ 160 characters, whole words). */
export function clip(text: string, max = 160): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trim() + "…";
}

type Json = Record<string, unknown>;

export const organizationLd = (): Json => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: SITE_NAME,
  alternateName: SITE_NAME_EN,
  url: `${SITE_URL}/`,
  logo: LOGO_URL,
});

export const websiteLd = (): Json => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  name: SITE_NAME,
  alternateName: SITE_NAME_EN,
  url: `${SITE_URL}/`,
  inLanguage: "ar",
  publisher: { "@id": `${SITE_URL}/#organization` },
  potentialAction: {
    "@type": "SearchAction",
    target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/symbols?q={search_term_string}` },
    "query-input": "required name=search_term_string",
  },
});

export const mobileAppLd = (description: string): Json => ({
  "@context": "https://schema.org",
  "@type": "MobileApplication",
  name: SITE_NAME,
  alternateName: SITE_NAME_EN,
  operatingSystem: "iOS, Android",
  applicationCategory: "LifestyleApplication",
  inLanguage: ["ar", "en"],
  description,
  url: `${SITE_URL}/`,
  image: LOGO_URL,
  offers: { "@type": "Offer", price: "0", priceCurrency: "SAR" },
  publisher: { "@id": `${SITE_URL}/#organization` },
});

export const faqLd = (items: { q: string; a: string }[]): Json => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: items.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

export const breadcrumbLd = (items: { name: string; path: string }[]): Json => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: absUrl(it.path) })),
});

/** JSON for a <script type="application/ld+json"> tag ("<" escaped so text can't close the tag). */
export const ldJson = (data: Json | Json[]) => JSON.stringify(data).replace(/</g, "\\u003c");
