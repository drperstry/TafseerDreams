// Renders every app icon/logo PNG from the vector mark (assets/brand/mark.svg).
// Usage: node mobile/scripts/brand/render-brand.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const svg = fs.readFileSync(path.join(mobile, "assets/brand/mark.svg"), "utf8");
// Brand gradient (theme primary #237F9C between a lighter teal and the deep night teal).
const GRADIENT = "linear-gradient(145deg,#2E9CBD 0%,#237F9C 45%,#15495F 100%)";
const mark = (size) => svg.replace("<svg ", `<svg width="${size}" height="${size}" `);

const jobs = [
  // iOS / store icon: full bleed, no transparency (the OS rounds the corners).
  { file: "icon.png", size: 1024, html: (s) => `<div style="width:${s}px;height:${s}px;background:${GRADIENT}">${mark(s)}</div>` },
  // Android adaptive icon: gradient layer + mark inside the 66% safe zone.
  { file: "android-icon-background.png", size: 1024, html: (s) => `<div style="width:${s}px;height:${s}px;background:${GRADIENT}"></div>` },
  { file: "android-icon-foreground.png", size: 1024, transparent: true, html: (s) => `<div style="width:${s}px;height:${s}px;display:flex;align-items:center;justify-content:center">${mark(Math.round(s * 0.72))}</div>` },
  { file: "android-icon-monochrome.png", size: 1024, transparent: true, html: (s) => `<div style="width:${s}px;height:${s}px;display:flex;align-items:center;justify-content:center;filter:brightness(0) invert(1)">${mark(Math.round(s * 0.72))}</div>` },
  // Rounded tile: splash, favicon, and the logo used in the app and on posters.
  ...[["splash-icon.png", 1024], ["favicon.png", 196], ["logo.png", 512]].map(([file, size]) => ({
    file, size, transparent: true,
    html: (s) => `<div style="width:${s}px;height:${s}px;border-radius:${Math.round(s * 0.225)}px;overflow:hidden;background:${GRADIENT}">${mark(s)}</div>`,
  })),
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const j of jobs) {
  await page.setViewportSize({ width: j.size, height: j.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${j.html(j.size)}</body></html>`);
  await page.screenshot({ path: path.join(mobile, "assets", j.file), omitBackground: !!j.transparent });
  console.log("wrote assets/" + j.file);
}
await browser.close();
