// Renders the website icons and the Open Graph image from the vector mark
// (assets/brand/mark.svg) into public/: favicon.ico (16+32), icons/icon.svg,
// icons/icon-{96,192,512}.png, icons/maskable-512.png, apple-touch-icon.png (180)
// and og/og-default.jpg (1200×630).
// Usage: NODE_PATH=$(npm root -g) node mobile/scripts/seo/render-web-icons.mjs  (needs Playwright)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pub = path.join(mobile, "public");
const svg = fs.readFileSync(path.join(mobile, "assets/brand/mark.svg"), "utf8");
// Same gradient as scripts/brand/render-brand.mjs (brand teal).
const STOPS = [["0", "#2E9CBD"], ["0.45", "#237F9C"], ["1", "#15495F"]];
const GRADIENT = `linear-gradient(145deg,${STOPS.map(([o, c]) => `${c} ${Number(o) * 100}%`).join(",")})`;
const mark = (size) => svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
const tile = (s, round = true) =>
  `<div style="width:${s}px;height:${s}px;border-radius:${round ? Math.round(s * 0.225) : 0}px;overflow:hidden;background:${GRADIENT}">${mark(s)}</div>`;

fs.mkdirSync(path.join(pub, "icons"), { recursive: true });
fs.mkdirSync(path.join(pub, "og"), { recursive: true });

// SVG favicon: the mark on a rounded gradient tile, as one self-contained file.
const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<!--[\s\S]*?-->/g, "");
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">${STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient></defs>
<rect width="1024" height="1024" rx="230" fill="url(#bg)"/>${inner.replace(/\n\s*/g, "")}</svg>\n`;
fs.writeFileSync(path.join(pub, "icons/icon.svg"), iconSvg);

const fontDir = path.join(mobile, "node_modules/@expo-google-fonts/readex-pro");
const b64 = (p) => fs.readFileSync(p).toString("base64");
const fontCss = `
@font-face{font-family:Readex;font-weight:400;src:url(data:font/ttf;base64,${b64(path.join(fontDir, "400Regular/ReadexPro_400Regular.ttf"))})}
@font-face{font-family:Readex;font-weight:600;src:url(data:font/ttf;base64,${b64(path.join(fontDir, "600SemiBold/ReadexPro_600SemiBold.ttf"))})}`;

const og = `<div style="width:1200px;height:630px;background:${GRADIENT};display:flex;align-items:center;justify-content:center;gap:64px;direction:rtl;font-family:Readex;color:#fff">
  <div style="width:300px;height:300px;border-radius:68px;overflow:hidden;background:rgba(255,255,255,.08);box-shadow:0 24px 60px rgba(0,0,0,.25)">${mark(300)}</div>
  <div style="max-width:720px;display:flex;flex-direction:column;gap:18px">
    <div style="font-weight:600;font-size:84px;line-height:1.1">رموز الرؤى</div>
    <div style="font-size:36px;line-height:1.45;opacity:.95">تفسير الرؤى والأحلام مع مفسرين معتمدين</div>
    <div style="font-size:26px;opacity:.8;direction:ltr;text-align:right">Rumooz Al-Ruaa · Dream interpretation</div>
  </div>
</div>`;

const jobs = [
  ...[96, 192, 512].map((s) => ({ file: `icons/icon-${s}.png`, size: s, transparent: true, html: tile(s) })),
  // Maskable: full bleed, mark inside the 80% safe zone.
  { file: "icons/maskable-512.png", size: 512, html: `<div style="width:512px;height:512px;background:${GRADIENT};display:flex;align-items:center;justify-content:center">${mark(410)}</div>` },
  // iOS home screen: square, opaque (iOS rounds it).
  { file: "apple-touch-icon.png", size: 180, html: tile(180, false) },
  { file: "_fav32.png", size: 32, transparent: true, html: tile(32) },
  { file: "_fav16.png", size: 16, transparent: true, html: tile(16) },
  { file: "og/og-default.jpg", w: 1200, h: 630, type: "jpeg", html: og },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const j of jobs) {
  const w = j.w ?? j.size, h = j.h ?? j.size;
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<html><head><style>${fontCss}</style></head><body style="margin:0;background:transparent">${j.html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(pub, j.file);
  await page.screenshot({ path: out, type: j.type ?? "png", quality: j.type === "jpeg" ? 86 : undefined, omitBackground: !!j.transparent });
  console.log("wrote public/" + j.file);
}
await browser.close();

// favicon.ico: PNG-compressed entries (16 and 32), supported by every current browser.
const pngs = ["_fav16.png", "_fav32.png"].map((f) => fs.readFileSync(path.join(pub, f)));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
let offset = 6 + 16 * pngs.length;
const dir = pngs.map((png, i) => {
  const e = Buffer.alloc(16), s = i === 0 ? 16 : 32;
  e.writeUInt8(s, 0); e.writeUInt8(s, 1); e.writeUInt8(0, 2); e.writeUInt8(0, 3);
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12);
  offset += png.length;
  return e;
});
fs.writeFileSync(path.join(pub, "favicon.ico"), Buffer.concat([header, ...dir, ...pngs]));
["_fav16.png", "_fav32.png"].forEach((f) => fs.unlinkSync(path.join(pub, f)));
console.log("wrote public/favicon.ico");
