// Renders social-media posters and store screenshots (Arabic + English) from
// HTML templates with Playwright, using the app's font (Readex Pro), icons
// (Ionicons) and brand colours, with real app screens inside a phone frame.
//
// Usage: node mobile/scripts/promo/render-posters.mjs <shots-dir>
//   <shots-dir> = output of scripts/demo/capture-all.mjs (has ar-light/, en-light/, ar-dark/ + manifest.json)
// Output: mobile/store/promo/social/*.jpg and mobile/store/screenshots-poster/{ios,android}/*.jpg
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const mobile = path.resolve(here, "../..");
const shotsDir = path.resolve(process.argv[2] ?? "");
if (!fs.existsSync(path.join(shotsDir, "manifest.json"))) {
  console.error("usage: node render-posters.mjs <shots-dir with manifest.json>");
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(path.join(shotsDir, "manifest.json"), "utf8"));

const fontDir = path.join(mobile, "node_modules/@expo-google-fonts/readex-pro");
const ionDir = path.join(mobile, "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons");
const glyphs = JSON.parse(fs.readFileSync(path.join(ionDir, "glyphmaps/Ionicons.json"), "utf8"));
const b64 = (p) => fs.readFileSync(p).toString("base64");
const fontCss = `
@font-face{font-family:Readex;font-weight:400;src:url(data:font/ttf;base64,${b64(path.join(fontDir, "400Regular/ReadexPro_400Regular.ttf"))})}
@font-face{font-family:Readex;font-weight:600;src:url(data:font/ttf;base64,${b64(path.join(fontDir, "600SemiBold/ReadexPro_600SemiBold.ttf"))})}
@font-face{font-family:Readex;font-weight:700;src:url(data:font/ttf;base64,${b64(path.join(fontDir, "700Bold/ReadexPro_700Bold.ttf"))})}
@font-face{font-family:Ion;src:url(data:font/ttf;base64,${b64(path.join(ionDir, "Fonts/Ionicons.ttf"))})}`;
const logo = `data:image/jpeg;base64,${b64(path.join(mobile, "assets/logo.jpg"))}`;
const icon = (name, size, color) =>
  `<span style="font-family:Ion;font-size:${size}px;color:${color};line-height:1">&#${glyphs[name]};</span>`;

/** Find a screenshot by slug (file name without the NN- prefix) in a set (ar-light, en-light, ar-dark). */
function shot(set, ...slugs) {
  for (const slug of slugs) {
    const m = manifest.find((x) => x.file.startsWith(set + "/") && x.file.replace(/^.*\/\d+-/, "") === `${slug}.jpg`);
    if (m) return `data:image/jpeg;base64,${b64(path.join(shotsDir, m.file))}`;
  }
  throw new Error(`no screenshot for ${slugs.join(" | ")} in ${set}`);
}

// Brand tokens (mobile/src/lib/theme.ts)
const C = { teal: "#237F9C", tealLight: "#5CC2DD", steel: "#5B87A1", night: "#0B1F29", night2: "#123341", bg: "#F4F8FA", text: "#14232B", muted: "#5B6B75", soft: "#E2F2F7" };

const T = {
  ar: {
    dir: "rtl", name: "رموز الرؤى",
    heroTitle: "رؤياك… بين يدي مفسّر موثوق",
    heroSub: "اكتب رؤياك، اختر مفسّرك، واستلم التفسير في الوقت الذي تختاره.",
    cta: "حمّل التطبيق الآن",
    stores: "App Store · Google Play · الويب",
    whyTitle: "لماذا «رموز الرؤى»؟",
    features: [
      ["lock-closed", "خصوصية تامة", "طلبك مجهول الاسم، وبيانات التواصل تُخفى تلقائيًا"],
      ["shield-checkmark", "ضمان الوقت", "لم يصلك الرد في موعده؟ يُسترد مبلغك تلقائيًا"],
      ["flash", "اختر سرعتك", "خلال 6 أو 24 أو 48 ساعة، والسعر واضح قبل الدفع"],
      ["call", "مكالمة صوتية", "احجز موعدًا وتحدّث مع المفسّر مباشرة"],
    ],
    symTitle: "قاموس رموز الأحلام",
    symBadge: "مجانًا",
    symSub: "البحر، المطر، الطيران… ابحث عن أي رمز واقرأ دلالته.",
    stTitle: "رؤى تحققت",
    stSub: "قصص حقيقية يشاركها أصحابها دون أسمائهم.",
    storyTitle: "تفسيرك يصلك في محادثة خاصة",
    storySub: "مفسّرون موثوقون · خصوصية تامة · ضمان الوقت",
    store: [
      ["مفسّرون موثوقون بين يديك", "تقييمات حقيقية وسرعة رد واضحة", ["home-dreamer"]],
      ["اختر مفسّرك بثقة", "الخبرة والتقييم وسرعة الرد في صفحة واحدة", ["mofaser-profile"]],
      ["اختر سرعة الرد", "والسعر كاملًا واضح قبل الدفع", ["order-new"]],
      ["محادثة خاصة ومجهولة الاسم", "بيانات التواصل تُخفى تلقائيًا", ["chat"]],
      ["قاموس رموز الأحلام مجانًا", "ابحث عن أي رمز واقرأ دلالته", ["symbols"]],
      ["رؤى تحققت", "قصص حقيقية يشاركها أصحابها", ["stories-tab"]],
    ],
  },
  en: {
    dir: "ltr", name: "Rumooz Al-Ruaa",
    heroTitle: "Your dream, in trusted hands",
    heroSub: "Write your dream, choose your interpreter, and get your interpretation on your schedule.",
    cta: "Download the app",
    stores: "App Store · Google Play · Web",
    whyTitle: "Why Rumooz Al-Ruaa?",
    features: [
      ["lock-closed", "Complete privacy", "Anonymous requests; contact details hidden automatically"],
      ["shield-checkmark", "On-time guarantee", "No reply in time? You're refunded automatically"],
      ["flash", "Choose your speed", "6, 24 or 48 hours, with the price shown before you pay"],
      ["call", "Voice calls", "Book a time and talk to your interpreter live"],
    ],
    symTitle: "Dream Symbols dictionary",
    symBadge: "Free",
    symSub: "Sea, rain, flying… look up any symbol and read its meaning.",
    stTitle: "Dreams that came true",
    stSub: "Real stories, shared anonymously by the people who saw them.",
    storyTitle: "Your interpretation arrives in a private chat",
    storySub: "Trusted interpreters · Full privacy · On-time guarantee",
    store: [
      ["Trusted interpreters at your fingertips", "Real ratings and clear reply times", ["home-dreamer"]],
      ["Choose with confidence", "Experience, rating and reply time on one page", ["mofaser-profile"]],
      ["Pick your reply speed", "Full price shown before you pay", ["order-new"]],
      ["Private, anonymous chat", "Contact details hidden automatically", ["chat"]],
      ["Free Dream Symbols dictionary", "Look up any symbol and its meaning", ["symbols"]],
      ["Dreams that came true", "Real stories, shared anonymously", ["stories-tab"]],
    ],
  },
};

const base = (w, h, dir, body, bg) => `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><style>${fontCss}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden}
body{font-family:Readex,sans-serif;background:${bg};color:#fff;position:relative}
.stars{position:absolute;inset:0;background-image:
 radial-gradient(2px 2px at 12% 18%,#ffffffb0 50%,transparent 51%),radial-gradient(1.5px 1.5px at 78% 12%,#ffffff90 50%,transparent 51%),
 radial-gradient(2px 2px at 64% 34%,#ffffff70 50%,transparent 51%),radial-gradient(1.5px 1.5px at 30% 62%,#ffffff60 50%,transparent 51%),
 radial-gradient(2.5px 2.5px at 88% 70%,#ffffff80 50%,transparent 51%),radial-gradient(1.5px 1.5px at 8% 84%,#ffffff70 50%,transparent 51%),
 radial-gradient(2px 2px at 46% 8%,#ffffff80 50%,transparent 51%),radial-gradient(1.5px 1.5px at 92% 40%,#ffffff60 50%,transparent 51%)}
.glow{position:absolute;border-radius:50%;filter:blur(80px);opacity:.55}
.logo{background:#fff;border-radius:28px;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 12px 40px #00000040}
.logo img{display:block}
.phone{position:absolute;border-radius:64px;background:#0d1418;padding:16px;box-shadow:0 40px 90px #00000070, inset 0 0 0 3px #4a5d68}
.phone img{display:block;width:100%;height:100%;object-fit:cover;object-position:top;border-radius:50px}
.notch{position:absolute;top:28px;left:50%;transform:translateX(-50%);width:120px;height:34px;border-radius:20px;background:#0d1418}
.pill{display:inline-flex;align-items:center;gap:14px;border-radius:999px;font-weight:700}
</style></head><body>${body}</body></html>`;

const night = `linear-gradient(160deg,${C.night} 0%,${C.night2} 55%,${C.teal} 140%)`;
const phone = (img, x, y, w, extra = "", dark = false) => {
  // Frame + a status-bar strip above the screen, so the notch never covers the app header.
  const pad = Math.round(w * 0.042), r = Math.round(w * 0.165), bar = Math.round(w * 0.13);
  const sw = w - 2 * pad, sh = Math.round(sw * 844 / 390);
  return `<div class="phone" style="left:${x}px;top:${y}px;width:${w}px;height:${sh + 2 * pad}px;padding:${pad}px;border-radius:${r}px;${extra}">`
    + `<div style="width:100%;height:100%;border-radius:${r - pad}px;overflow:hidden;background:${dark ? "#0E161C" : "#F4F8FA"}">`
    + `<div style="height:${bar}px"></div><img src="${img}" style="width:100%;height:${sh - bar}px;object-fit:cover;object-position:top;border-radius:0"></div>`
    + `<div class="notch" style="top:${Math.round(pad + w * 0.03)}px;width:${Math.round(w * 0.3)}px;height:${Math.round(w * 0.075)}px;border-radius:${Math.round(w * 0.05)}px"></div></div>`;
};
const logoBox = (size) => `<div class="logo" style="width:${size}px;height:${size}px;padding:${size * 0.08}px"><img src="${logo}" style="width:100%;height:100%;object-fit:contain"></div>`;
const side = (t, a, b) => (t.dir === "rtl" ? a : b); // pick by direction

function hero(t, L) {
  const home = shot(`${L}-light`, "home-dreamer");
  return base(1080, 1080, t.dir, `
  <div class="stars"></div>
  <div class="glow" style="width:520px;height:520px;background:${C.teal};${side(t, "left", "right")}:-120px;bottom:-160px"></div>
  <div style="position:absolute;top:80px;${side(t, "right", "left")}:80px;width:520px">
    ${logoBox(132)}
    <div style="margin-top:44px;font-size:${L === "ar" ? 66 : 60}px;font-weight:700;line-height:1.25">${t.heroTitle}</div>
    <div style="margin-top:26px;font-size:30px;line-height:1.6;color:#cfe6ee">${t.heroSub}</div>
    <div class="pill" style="margin-top:44px;background:#fff;color:${C.teal};font-size:30px;padding:22px 36px">${icon("download-outline", 34, C.teal)} ${t.cta}</div>
    <div style="margin-top:22px;font-size:22px;color:#9fc3d0">${t.stores}</div>
  </div>
  ${phone(home, t.dir === "rtl" ? 90 : 610, 150, 380, "transform:rotate(" + (t.dir === "rtl" ? "-6" : "6") + "deg)")}
  <div style="position:absolute;top:70px;${side(t, "left", "right")}:70px">${icon("moon", 64, "#f3e3a6")}</div>`, night);
}

function features(t, L) {
  const cards = t.features.map(([ic, h, p]) => `
    <div style="display:flex;gap:28px;align-items:flex-start;background:#ffffff;border-radius:34px;padding:46px 40px;box-shadow:0 10px 30px #0b1f2914">
      <div style="flex:none;width:104px;height:104px;border-radius:30px;background:${C.soft};display:flex;align-items:center;justify-content:center">${icon(ic, 54, C.teal)}</div>
      <div><div style="font-size:40px;font-weight:700;color:${C.text}">${h}</div>
      <div style="margin-top:10px;font-size:29px;line-height:1.55;color:${C.muted}">${p}</div></div>
    </div>`).join("");
  return base(1080, 1350, t.dir, `
  <div class="glow" style="width:600px;height:600px;background:#bfe3ee;${side(t, "left", "right")}:-200px;top:-200px"></div>
  <div style="position:absolute;inset:80px 80px auto 80px;display:flex;align-items:center;justify-content:space-between">
    <div style="font-size:58px;font-weight:700;color:${C.text}">${t.whyTitle}</div>${logoBox(110)}
  </div>
  <div style="position:absolute;top:250px;left:80px;right:80px;display:flex;flex-direction:column;gap:32px">${cards}</div>
  <div style="position:absolute;bottom:70px;left:80px;right:80px;display:flex;align-items:center;justify-content:space-between">
    <div class="pill" style="background:${C.teal};color:#fff;font-size:30px;padding:22px 36px">${icon("download-outline", 34, "#fff")} ${t.cta}</div>
    <div style="font-size:22px;color:${C.muted}">${t.stores}</div>
  </div>`, `linear-gradient(180deg,#eaf5f9 0%,${C.bg} 60%)`);
}

function spotlight(t, L, img, title, sub, badge, ic) {
  return base(1080, 1080, t.dir, `
  <div class="stars"></div>
  <div class="glow" style="width:520px;height:520px;background:${C.steel};${side(t, "left", "right")}:-160px;top:-140px"></div>
  <div style="position:absolute;top:110px;${side(t, "right", "left")}:80px;width:500px">
    <div style="width:104px;height:104px;border-radius:30px;background:#ffffff1f;display:flex;align-items:center;justify-content:center">${icon(ic, 56, "#fff")}</div>
    <div style="margin-top:40px;font-size:62px;font-weight:700;line-height:1.25">${title}</div>
    ${badge ? `<div class="pill" style="margin-top:22px;background:#f3e3a6;color:${C.night};font-size:28px;padding:10px 26px">${badge}</div>` : ""}
    <div style="margin-top:26px;font-size:30px;line-height:1.6;color:#cfe6ee">${sub}</div>
    <div style="margin-top:50px;display:flex;align-items:center;gap:20px">${logoBox(92)}<div style="font-size:30px;font-weight:700">${t.name}</div></div>
  </div>
  ${phone(img, t.dir === "rtl" ? 90 : 610, 120, 380)}`, night);
}

function story(t, L) {
  const chat = shot(`${L}-light`, "chat");
  return base(1080, 1920, t.dir, `
  <div class="stars"></div>
  <div class="glow" style="width:700px;height:700px;background:${C.teal};left:190px;top:900px"></div>
  <div style="position:absolute;top:120px;left:0;right:0;text-align:center">
    <div style="display:inline-block">${logoBox(150)}</div>
    <div style="margin:46px 90px 0;font-size:64px;font-weight:700;line-height:1.3">${t.storyTitle}</div>
    <div style="margin-top:24px;font-size:30px;color:#cfe6ee">${t.storySub}</div>
  </div>
  ${phone(chat, 300, 640, 480)}
  <div style="position:absolute;bottom:110px;left:0;right:0;text-align:center">
    <div class="pill" style="background:#fff;color:${C.teal};font-size:36px;padding:26px 48px">${icon("arrow-up-circle", 42, C.teal)} ${t.cta}</div>
  </div>`, night);
}

function storeShot(t, L, [title, sub, routes], w, h, dark) {
  const img = shot(dark ? `${L}-dark` : `${L}-light`, ...routes);
  const k = w / 1290;
  const pw = Math.round(900 * k * (h / w < 1.9 ? 0.82 : 1));
  return base(w, h, t.dir, `
  ${dark ? '<div class="stars"></div>' : ""}
  <div style="position:absolute;top:${Math.round(150 * k)}px;left:${Math.round(90 * k)}px;right:${Math.round(90 * k)}px;text-align:center;color:${dark ? "#fff" : C.text}">
    <div style="font-size:${Math.round(88 * k)}px;font-weight:700;line-height:1.25">${title}</div>
    <div style="margin-top:${Math.round(28 * k)}px;font-size:${Math.round(52 * k)}px;color:${dark ? "#cfe6ee" : C.muted}">${sub}</div>
  </div>
  ${phone(img, Math.round((w - pw) / 2), Math.round(h * 0.25), pw, "", dark)}`,
  dark ? night : `linear-gradient(180deg,#d9eff6 0%,#eef5f8 45%,${C.bg} 100%)`);
}

const out = (...p) => { const f = path.join(mobile, "store", ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function render(html, w, h, file) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await page.screenshot({ path: file, type: "jpeg", quality: 88 });
  console.log("wrote", path.relative(mobile, file));
}

for (const L of ["ar", "en"]) {
  const t = T[L];
  await render(hero(t, L), 1080, 1080, out("promo/social", `01-hero-${L}.jpg`));
  await render(features(t, L), 1080, 1350, out("promo/social", `02-features-${L}.jpg`));
  await render(spotlight(t, L, shot(`${L}-light`, "symbols"), t.symTitle, t.symSub, t.symBadge, "book"), 1080, 1080, out("promo/social", `03-symbols-${L}.jpg`));
  await render(spotlight(t, L, shot(`${L}-light`, "stories-tab"), t.stTitle, t.stSub, "", "sparkles"), 1080, 1080, out("promo/social", `04-stories-${L}.jpg`));
  await render(story(t, L), 1080, 1920, out("promo/social", `05-story-${L}.jpg`));
  for (const [i, s] of t.store.entries()) {
    const n = String(i + 1).padStart(2, "0");
    const dark = i === 3; // one dark-mode shot shows the dark theme
    const useDark = dark && manifest.some((m) => m.file.startsWith(`${L}-dark/`));
    await render(storeShot(t, L, s, 1290, 2796, useDark), 1290, 2796, out("screenshots-poster/ios-6.7", `${n}-${L}.jpg`));
    await render(storeShot(t, L, s, 1080, 1920, useDark), 1080, 1920, out("screenshots-poster/android", `${n}-${L}.jpg`));
  }
}
await browser.close();
