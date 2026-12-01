#!/usr/bin/env node
// Store screenshots of the public screens from the web export.
//
//   cd mobile && npm run build:web && node scripts/store-screenshots.mjs
//
// Serves mobile/dist (SPA fallback to index.html) on a local port and captures
// sign-in, privacy and terms in Arabic and English, light and dark, at:
//   ios-6.7     1290x2796 (430x932 viewport, deviceScaleFactor 3)
//   android     1080x1920 (360x640 viewport, deviceScaleFactor 3)
// Output: mobile/store/screenshots/<device>/<locale>-<theme>-<screen>.png
// Needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`).
// Signed-in screens need a configured backend and test accounts (see store/README.md).
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const OUT = join(ROOT, "store", "screenshots");

const DEVICES = [
  { name: "ios-6.7", viewport: { width: 430, height: 932 }, deviceScaleFactor: 3 },
  { name: "android", viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 },
];
const SCREENS = [
  { name: "signin", path: "/" },
  { name: "privacy", path: "/privacy" },
  { name: "terms", path: "/terms" },
];
const LOCALES = ["ar", "en"];
const THEMES = ["light", "dark"];

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".ttf": "font/ttf", ".svg": "image/svg+xml",
};

if (!existsSync(join(DIST, "index.html"))) {
  console.error("mobile/dist not found. Run `npm run build:web` first.");
  process.exit(1);
}

const server = createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  let file = normalize(join(DIST, url));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
let count = 0;
try {
  for (const device of DEVICES) {
    mkdirSync(join(OUT, device.name), { recursive: true });
    for (const locale of LOCALES) {
      for (const theme of THEMES) {
        const context = await browser.newContext({
          viewport: device.viewport, deviceScaleFactor: device.deviceScaleFactor,
          colorScheme: theme, locale, isMobile: true, hasTouch: true,
        });
        // The app reads its language from AsyncStorage (localStorage on web).
        await context.addInitScript((l) => { try { localStorage.setItem("tafseer.locale", l); } catch {} }, locale);
        // No backend in this mode: fail Supabase calls fast so the app uses its defaults.
        await context.route(/:54321\//, (route) => route.abort());
        const page = await context.newPage();
        for (const screen of SCREENS) {
          await page.goto(base + screen.path, { waitUntil: "networkidle" });
          await page.waitForTimeout(800); // fonts + layout settle
          const file = join(OUT, device.name, `${locale}-${theme}-${screen.name}.png`);
          await page.screenshot({ path: file });
          count++;
          console.log("saved", file.slice(ROOT.length + 1));
        }
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`${count} screenshots in store/screenshots/`);
