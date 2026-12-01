// Post-export step for the web build (run by `npm run build:web`):
// 1. copies the prerendered not-found page to 404.html (Vercel serves it for unknown URLs);
// 2. checks that every inline <script> in the exported HTML is allowed by a sha256 hash in the
//    Content-Security-Policy of ../vercel.json — otherwise the deployed site would not start
//    (e.g. after an Expo upgrade changes the hydration snippet). Fails the build with the new hash.
//
// Usage: node scripts/seo/check-export.mjs [outDir=dist]
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.resolve(process.argv[2] ?? "dist");
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const notFound = path.join(out, "+not-found.html");
if (fs.existsSync(notFound)) fs.copyFileSync(notFound, path.join(out, "404.html"));

const vercel = JSON.parse(fs.readFileSync(path.join(repo, "vercel.json"), "utf8"));
const csp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === "Content-Security-Policy")?.value ?? "";
const allowed = new Set([...csp.matchAll(/'sha256-([^']+)'/g)].map((m) => m[1]));

const htmlFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? htmlFiles(p) : e.name.endsWith(".html") ? [p] : [];
});

const missing = new Map();
for (const file of htmlFiles(out)) {
  const html = fs.readFileSync(file, "utf8");
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/application\/ld\+json/.test(m[1]) || !m[2]) continue; // JSON-LD is data, not script
    const hash = crypto.createHash("sha256").update(m[2]).digest("base64");
    if (!allowed.has(hash)) missing.set(hash, path.relative(out, file));
  }
}
if (missing.size) {
  for (const [hash, file] of missing) console.error(`CSP: inline script in ${file} needs 'sha256-${hash}' in vercel.json script-src`);
  process.exit(1);
}
console.log("check-export: CSP hashes ok, 404.html written");
