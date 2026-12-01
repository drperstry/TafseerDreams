// Writes <out>/sitemap.xml and <out>/robots.txt for the web export (run by `npm run build:web`).
//
// Always: the static public pages, with the site URL from EXPO_PUBLIC_SITE_URL (default https://rumooz.app).
// When EXPO_PUBLIC_SUPABASE_URL + EXPO_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_URL + SUPABASE_ANON_KEY) are set:
// also published dream symbols, approved public-feed posts and interpreter profiles, read with the anon
// key (RLS decides what is public). Any network/API error falls back to the static list — never fails the build.
//
// Usage: node scripts/seo/build-sitemap.mjs [outDir=dist]
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "dist");
const SITE = (process.env.EXPO_PUBLIC_SITE_URL || "https://rumooz.app").replace(/\/+$/, "");
const API = (process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
const MAX = 45000; // sitemap limit is 50,000 URLs

/** Public pages that exist in every build (keep in sync with isIndexablePath in src/lib/seo.ts). */
export const STATIC_PAGES = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/symbols", changefreq: "daily", priority: "0.9" },
  { path: "/feed", changefreq: "daily", priority: "0.8" },
  { path: "/help", changefreq: "monthly", priority: "0.5" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
  { path: "/delete-account", changefreq: "yearly", priority: "0.2" },
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const day = (iso) => (iso ? String(iso).slice(0, 10) : undefined);

async function rest(query) {
  const rows = [];
  for (let from = 0; from < MAX; from += 1000) {
    const res = await fetch(`${API}/rest/v1/${query}`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + 999}`, "Range-Unit": "items" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`${query.split("?")[0]}: HTTP ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

async function dynamicPages() {
  if (!API || !KEY) {
    console.log("sitemap: no Supabase env, static pages only");
    return [];
  }
  try {
    const [settings] = await rest("app_settings?select=feature_symbols,feature_public_feed&id=eq.1");
    const on = (k) => settings?.[k] !== false;
    const [symbols, posts, mofasers] = await Promise.all([
      on("feature_symbols") ? rest("dream_symbols?select=id,updated_at&published=is.true&order=sort.asc,id.asc") : [],
      on("feature_public_feed") ? rest("public_dreams?select=id,published_at&status=eq.approved&order=published_at.desc") : [],
      rest("profiles?select=id,updated_at&role=eq.mofaser&is_suspended=is.false&order=id.asc"),
    ]);
    console.log(`sitemap: ${symbols.length} symbols, ${posts.length} feed posts, ${mofasers.length} interpreters`);
    return [
      ...symbols.map((s) => ({ path: `/symbols/${s.id}`, lastmod: day(s.updated_at), changefreq: "monthly", priority: "0.7" })),
      ...posts.map((p) => ({ path: `/feed/${p.id}`, lastmod: day(p.published_at), changefreq: "yearly", priority: "0.5" })),
      ...mofasers.map((m) => ({ path: `/mofaser/${m.id}`, lastmod: day(m.updated_at), changefreq: "weekly", priority: "0.6" })),
    ];
  } catch (e) {
    console.warn(`sitemap: dynamic pages skipped (${e.message})`);
    return [];
  }
}

export function sitemapXml(pages, site = SITE) {
  const urls = pages.slice(0, MAX).map((p) => [
    "  <url>",
    `    <loc>${esc(site + p.path)}</loc>`,
    p.lastmod ? `    <lastmod>${p.lastmod}</lastmod>` : null,
    p.changefreq ? `    <changefreq>${p.changefreq}</changefreq>` : null,
    p.priority ? `    <priority>${p.priority}</priority>` : null,
    "  </url>",
  ].filter(Boolean).join("\n"));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

if (!fs.existsSync(out)) {
  console.error(`sitemap: ${out} does not exist (run expo export first)`);
  process.exit(1);
}
const pages = [...STATIC_PAGES, ...(await dynamicPages())];
fs.writeFileSync(path.join(out, "sitemap.xml"), sitemapXml(pages));
// robots.txt from public/ with the real site URL in the Sitemap line.
const robotsSrc = path.join(out, "robots.txt");
if (fs.existsSync(robotsSrc)) {
  fs.writeFileSync(robotsSrc, fs.readFileSync(robotsSrc, "utf8").replace(/^Sitemap:.*$/m, `Sitemap: ${SITE}/sitemap.xml`));
}
console.log(`sitemap: wrote ${pages.length} URLs for ${SITE}`);
