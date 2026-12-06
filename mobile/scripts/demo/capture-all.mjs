#!/usr/bin/env node
// Capture demo screenshots of every screen of the web build against a mocked Supabase.
//
//   1. Build:  cd mobile && EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co EXPO_PUBLIC_SUPABASE_ANON_KEY=demo-anon \
//              npx expo export -p web --clear --output-dir <dist>
//   2. Run:    node mobile/scripts/demo/capture-all.mjs --dist <dist> --out <shots-dir> [--only <slug-substring>] [--sets ar-light,en-light,ar-dark]
//
// Output: <out>/<lang>-<theme>/<NN>-<slug>.jpg and <out>/manifest.json.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { buildFixtures } from "./fixtures.mjs";
import { installMock, seedStorage } from "./mock-supabase.mjs";

// ── args ─────────────────────────────────────────────────────────────────
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "true"]);
  return acc;
}, []));
const DIST = resolve(args.dist ?? process.env.DEMO_DIST ?? "dist");
const OUT = resolve(args.out ?? process.env.DEMO_OUT ?? "demo-shots");
const ONLY = args.only ?? null;
const SETS = (args.sets ?? "ar-light,en-light,ar-dark").split(",");
if (!existsSync(join(DIST, "index.html"))) {
  console.error(`No web build at ${DIST} (index.html missing). Build first, see README.md.`);
  process.exit(1);
}

// Playwright may be installed globally only.
async function loadPlaywright() {
  try { return await import("playwright"); } catch {}
  const root = execSync("npm root -g").toString().trim();
  return createRequire(join(root, "noop.js"))("playwright");
}

// ── static server (SPA fallback) ─────────────────────────────────────────
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2", ".ico": "image/x-icon", ".map": "application/json" };
function serve(dir) {
  const server = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = join(dir, p);
    if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) {
      // Route like Vercel (cleanUrls + rewrites): /a -> a.html or a/index.html; /a/<id> -> a/[id].html.
      const clean = p.replace(/\/$/, "");
      const parent = clean.slice(0, clean.lastIndexOf("/"));
      const candidates = [join(dir, `${clean}.html`), join(dir, clean, "index.html"), join(dir, `${parent}/[id].html`)];
      file = candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? join(dir, "index.html");
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// ── screens ──────────────────────────────────────────────────────────────
// persona: null = signed out. dark: also captured in Arabic dark mode.
// fill: [index among visible text inputs/areas, {ar, en}]; click: [{ar, en}] exact visible text.
const T = (ar, en) => ({ ar, en });
const SHOTS = [
  { slug: "sign-in", route: "/", persona: null, title: T("تسجيل الدخول", "Sign in"), desc: "Sign in with phone (WhatsApp/SMS code), email code, Google or a passkey." },
  { slug: "verify", route: "/verify?phone=%2B966551234567&channel=whatsapp", persona: null, title: T("رمز التحقق", "Verify code"), desc: "Enter the one-time code sent by WhatsApp, SMS or email." ,
    fill: [[0, T("482913", "482913")]] },
  { slug: "privacy", route: "/privacy", persona: null, title: T("سياسة الخصوصية", "Privacy policy"), desc: "Public privacy policy page (also linked from store listings)." },
  { slug: "terms", route: "/terms", persona: null, title: T("شروط الاستخدام", "Terms of use"), desc: "Public terms of use page." },

  { slug: "home-dreamer", route: "/", persona: "dreamer", dark: true, title: T("الرئيسية", "Home"), desc: "Discover interpreters: search, suggestions, sort/filter, plus shortcuts to stories, symbols and the public feed." },
  { slug: "stories-tab", route: "/stories", persona: "dreamer", dark: true, title: T("رؤى تحققت", "Dreams that came true"), desc: "Anonymous stories of dreams that came true, sortable by recent, reads, favourites or my favourites." },
  { slug: "orders-dreamer", route: "/orders", persona: "dreamer", dark: true, title: T("طلباتي", "My orders"), desc: "The dreamer's orders with status, actions (chat, rate, mark fulfilled, share, complain, reassign, bank transfer)." },
  { slug: "inbox-dreamer", route: "/inbox", persona: "dreamer", title: T("المحادثات", "Inbox"), desc: "All conversations (consultations and support) with unread badges." },
  { slug: "profile-dreamer", route: "/profile", persona: "dreamer", dark: true, title: T("حسابي", "Profile"), desc: "Account settings: name, become an interpreter, support, complaints, passkey, text size, language, legal links." },
  { slug: "mofaser-profile", route: "/mofaser/22222222-2222-4222-8222-222222222221", persona: "dreamer", dark: true, title: T("صفحة المفسّر", "Interpreter profile"), desc: "Interpreter profile: rating, response time, achievements, stories, current offer, services and reviews." },
  { slug: "order-new", route: "/order/new?serviceId=s1", persona: "dreamer", dark: true, title: T("طلب تفسير", "New request"), desc: "Write the dream, add context, pick a speed tier and payment method, then submit.",
    fill: [[0, T("رأيت في المنام أنني أمشي في سوق قديم، ووجدت خاتمًا من فضة فلبسته فكان على مقاسي تمامًا.", "I dreamt I was walking through an old market and found a silver ring; I put it on and it fitted perfectly.")]],
    click: [T("أنثى", "Female"), T("متزوج/ة", "Married"), T("الفجر", "Dawn")] },
  { slug: "order-reassign", route: "/order/new?reassign=o6", persona: "dreamer", title: T("إعادة إرسال الرؤيا", "Reassign request"), desc: "After a refund for a missed deadline, resend the same dream to another interpreter." },
  { slug: "order-bank", route: "/order/bank?orderId=o5", persona: "dreamer", title: T("الدفع بالتحويل البنكي", "Bank transfer"), desc: "Bank transfer checkout: platform bank details, then confirm the transfer with sender name and reference.",
    fill: [[0, T("ريم العتيبي", "Reem Al-Otaibi")], [1, T("TRX-552190", "TRX-552190")]] },
  { slug: "chat", route: "/chat/c1", persona: "dreamer", dark: true, title: T("المحادثة", "Chat"), desc: "Text consultation chat: the dream, the interpretation and follow-ups, with order status and actions on top." },
  { slug: "call", route: "/call/c4", persona: "dreamer", title: T("المكالمة الصوتية", "Voice call"), desc: "Live voice consultation (LiveKit) — shown while connecting.", settle: 2500 },
  { slug: "call-book", route: "/call/book?order=o4&mofaser=22222222-2222-4222-8222-222222222221", persona: "dreamer", title: T("حجز موعد المكالمة", "Book a call time"), desc: "Pick one of the interpreter's open call slots for a voice-call order." },
  { slug: "notifications", route: "/notifications", persona: "dreamer", title: T("الإشعارات", "Notifications"), desc: "In-app notification inbox; tapping an item opens the related screen." },
  { slug: "support", route: "/support", persona: "dreamer", title: T("الدعم", "Support"), desc: "FAQ, open a support ticket and see previous tickets.",
    fill: [[0, T("تعديل رقم الجوال", "Change my phone number")], [1, T("أرغب في تغيير رقم الجوال المرتبط بحسابي.", "I'd like to change the phone number linked to my account.")]] },
  { slug: "apply", route: "/apply", persona: "dreamer", title: T("انضم كمفسّر", "Become an interpreter"), desc: "Apply to become an interpreter (reviewed by the admin team).",
    fill: [[0, T("أفسّر الرؤى منذ سنوات وفق أصول التعبير المعروفة، وأحرص على الأسلوب الواضح المطمئن.", "I have interpreted dreams for years following the classical principles, with a clear and reassuring style.")], [1, T("٥ سنوات خبرة", "5 years of experience")]] },
  { slug: "complaints", route: "/complaints", persona: "dreamer", title: T("الشكاوى", "Complaints"), desc: "The dreamer's complaints with status; file a new one." },
  { slug: "complaint-new", route: "/complaints/new?orderId=o1", persona: "dreamer", title: T("تقديم شكوى", "File a complaint"), desc: "File a complaint about an order, with optional WhatsApp updates to the verified phone.",
    fill: [[0, T("تأخر الرد على سؤال المتابعة", "Late reply to my follow-up question")], [1, T("أرسلت سؤال متابعة قبل يومين ولم يصلني رد حتى الآن.", "I sent a follow-up question two days ago and haven't had a reply yet.")]] },
  { slug: "complaint-thread", route: "/complaints/cm1", persona: "dreamer", title: T("تفاصيل الشكوى", "Complaint thread"), desc: "A complaint thread between the dreamer and the support team." },
  { slug: "story", route: "/stories/st2", persona: "dreamer", title: T("قصة رؤيا تحققت", "Story"), desc: "One fulfilled-dream story: the dream, the interpretation and how it came true." },
  { slug: "story-share", route: "/stories/share?orderId=o3", persona: "dreamer", title: T("شارك قصتك", "Share your story"), desc: "Share (anonymously) how a dream came true; published after review." },
  { slug: "stories-interpreter", route: "/stories/mofaser/22222222-2222-4222-8222-222222222221", persona: "dreamer", title: T("قصص المفسّر", "Interpreter's stories"), desc: "All fulfilled-dream stories for one interpreter." },
  { slug: "symbols", route: "/symbols", persona: "dreamer", dark: true, title: T("رموز الأحلام", "Dream symbols"), desc: "Searchable A–Z dictionary of dream symbols with short meanings." },
  { slug: "symbol", route: "/symbols/sym-bahr", persona: "dreamer", title: T("معنى الرمز", "Symbol"), desc: "One dream symbol with its meaning, share and ask-an-interpreter buttons." },
  { slug: "feed", route: "/feed", persona: "dreamer", title: T("رؤى مفسّرة", "Interpreted dreams"), desc: "Public feed of anonymised dreams with their interpretations (shared by dreamers)." },
  { slug: "feed-post", route: "/feed/p2", persona: "dreamer", title: T("رؤيا مفسّرة", "Feed post"), desc: "One public dream with its interpretation and the interpreter." },

  { slug: "home-interpreter", route: "/", persona: "interpreter", title: T("الرئيسية (المفسّر)", "Interpreter home"), desc: "Availability toggle, followers/completed stats and the queue of open orders by due time." },
  { slug: "orders-interpreter", route: "/orders", persona: "interpreter", title: T("الطلبات الواردة", "Incoming orders"), desc: "All orders received by the interpreter with earnings and actions." },
  { slug: "inbox-interpreter", route: "/inbox", persona: "interpreter", title: T("محادثات المفسّر", "Interpreter inbox"), desc: "Interpreter conversations, including anonymous dreamers and the admin channel." },
  { slug: "chat-interpreter", route: "/chat/c7", persona: "interpreter", title: T("محادثة (المفسّر)", "Chat (interpreter)"), desc: "The interpreter's side of a consultation, with the Mark answered action." },
  { slug: "my-work", route: "/manage", persona: "interpreter", title: T("عملي", "My work"), desc: "Interpreter tools: services, offers, earnings, call slots, reviews, contact admin." },
  { slug: "profile-interpreter", route: "/profile", persona: "interpreter", title: T("حساب المفسّر", "Interpreter profile settings"), desc: "Interpreter profile fields: bio, experience, contact hours, daily free quota, public-feed consent." },
  { slug: "manage-services", route: "/manage/services", persona: "interpreter", title: T("خدماتي", "My services"), desc: "Create and edit services (text, voice call, express, bundles) and speed-tier prices." },
  { slug: "manage-offers", route: "/manage/offers", persona: "interpreter", title: T("العروض", "Offers"), desc: "Send a discount offer to followers and see past offers.",
    fill: [[0, T("عرض نهاية الشهر", "End of month offer")], [1, T("خصم على التفسير المكتوب لمدة ثلاثة أيام.", "A discount on written interpretations for three days.")], [2, T("10", "10")]] },
  { slug: "manage-earnings", route: "/manage/earnings", persona: "interpreter", title: T("الأرباح", "Earnings"), desc: "Balance, total earned, payout account and the ledger of earnings, commission and payouts." },
  { slug: "manage-reviews", route: "/manage/reviews", persona: "interpreter", title: T("تقييماتي", "My reviews"), desc: "Reviews from dreamers, with public replies." },
  { slug: "manage-slots", route: "/manage/slots", persona: "interpreter", title: T("مواعيد المكالمات", "Call slots"), desc: "Publish times available for live calls; see which are booked." },

  { slug: "home-admin", route: "/", persona: "admin", title: T("لوحة الإدارة", "Admin home"), desc: "Key numbers for the last 30 days and shortcuts to pending applications, support and reports." },
  { slug: "stories-admin", route: "/stories", persona: "admin", title: T("القصص (الإدارة)", "Stories (admin)"), desc: "Stories with the admin-only pending review filter." },
  { slug: "inbox-admin", route: "/inbox", persona: "admin", title: T("محادثات الإدارة", "Admin inbox"), desc: "Support tickets and interpreter channels." },
  { slug: "manage-admin", route: "/manage", persona: "admin", title: T("الإدارة", "Manage"), desc: "Admin menu: applications, users, analytics, orders, complaints, broadcast, symbols, feed review, settings." },
  { slug: "profile-admin", route: "/profile", persona: "admin", title: T("حساب المشرف", "Admin profile"), desc: "The admin's own account settings." },
  { slug: "admin-analytics", route: "/admin/analytics", persona: "admin", title: T("التحليلات", "Analytics"), desc: "Sales, revenue, refunds, response time, users and a daily chart for 7/30/90 days." },
  { slug: "admin-applications", route: "/admin/applications", persona: "admin", title: T("طلبات الانضمام", "Applications"), desc: "Approve or reject interpreter applications." },
  { slug: "admin-users", route: "/admin/users", persona: "admin", title: T("المستخدمون", "Users"), desc: "Interpreters, users and admins: roles, suspension, commission override, contact." },
  { slug: "admin-reports", route: "/admin/users?tab=reports", persona: "admin", title: T("البلاغات", "Reports"), desc: "Reported chat messages: suspend the user or resolve." },
  { slug: "admin-orders", route: "/admin/orders", persona: "admin", title: T("الطلبات", "Requests"), desc: "Every request by status with live counts, search and paging; opens the request detail." },
  { slug: "admin-complaints", route: "/complaints", persona: "admin", title: T("الشكاوى (الإدارة)", "Complaints (admin)"), desc: "Complaint queue with SLA stats and status filters." },
  { slug: "admin-broadcast", route: "/admin/broadcast", persona: "admin", title: T("إرسال تعميم", "Broadcast"), desc: "Send an announcement to interpreters, users or everyone.",
    fill: [[0, T("تحديث جديد في التطبيق", "New app update")], [1, T("أضفنا قاموس رموز الأحلام، تصفّحه الآن من الصفحة الرئيسية.", "We added the dream symbols dictionary — open it from the home screen.")]] },
  { slug: "admin-symbols", route: "/admin/symbols", persona: "admin", title: T("إدارة الرموز", "Manage symbols"), desc: "Manage the dream-symbols dictionary, drafts included." },
  { slug: "admin-symbol", route: "/admin/symbol?id=sym-qamar", persona: "admin", title: T("تعديل رمز", "Edit symbol"), desc: "Create or edit one symbol (Arabic/English name and meaning, publish switch)." },
  { slug: "admin-feed", route: "/admin/feed", persona: "admin", title: T("مراجعة المنشورات", "Feed review"), desc: "Review queue for dreams shared to the public feed." },
  { slug: "admin-request", route: "/admin/order/o7", persona: "admin", title: T("تفاصيل الطلب", "Request detail"), desc: "One request: parties, money, timeline, dream, actions allowed in its status and its audit history." },
  { slug: "admin-features", route: "/admin/features", persona: "admin", title: T("تشغيل الميزات وإيقافها", "Features"), desc: "Feature switches grouped by area; each change applies at once and is recorded in the audit log." },
  { slug: "admin-audit", route: "/admin/audit", persona: "admin", title: T("سجل الإجراءات", "Audit log"), desc: "Who changed what and when: settings, features, accounts, request actions and refunds." },
  { slug: "admin-settings", route: "/admin/settings", persona: "admin", title: T("الإعدادات", "Settings"), desc: "Feature switches, commission, prices, bank details, speed tiers and refund policies." },
];

// ── capture ──────────────────────────────────────────────────────────────
const SUSPICIOUS = /\bundefined\b|\bNaN\b|\[object |\bnull\b|PGRST|not mocked|JSON object requested/;

async function main() {
  const { chromium } = await loadPlaywright();
  const server = await serve(DIST);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const manifest = [];
  const problems = [];

  const sets = SETS.map((s) => { const [lang, theme] = s.split("-"); return { name: s, lang, theme }; });
  for (const set of sets) {
    const fx = buildFixtures(set.lang);
    const dir = join(OUT, set.name);
    mkdirSync(dir, { recursive: true });
    const list = SHOTS.map((s, i) => ({ ...s, nn: String(i + 1).padStart(2, "0") }))
      .filter((s) => (set.theme === "dark" ? s.dark : true))
      .filter((s) => !ONLY || s.slug.includes(ONLY));
    console.log(`\n▶ ${set.name}: ${list.length} screens`);

    for (const shot of list) {
      const persona = shot.persona ? fx.personas[shot.persona] : null;
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: set.theme, locale: set.lang === "ar" ? "ar-SA" : "en-US",
        timezoneId: "Asia/Riyadh", serviceWorkers: "block",
      });
      await seedStorage(context, { persona, lang: set.lang });
      const page = await context.newPage();
      const dialogs = [];
      page.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await installMock(page, fx, persona);

      try {
        await page.goto(base + shot.route, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: shot.settle ? shot.settle : 8000 }).catch(() => {});
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(600);
        for (const [i, text] of shot.fill ?? []) {
          const box = page.locator("textarea:visible, input:visible").nth(i);
          await box.fill(text[set.lang]);
          await box.blur().catch(() => {});
        }
        for (const text of shot.click ?? []) await page.getByText(text[set.lang], { exact: true }).first().click({ timeout: 3000 }).catch((e) => problems.push(`${set.name}/${shot.slug}: click "${text[set.lang]}" failed (${e.message.split("\n")[0]})`));
        if (shot.fill || shot.click) {
          await page.evaluate(() => document.activeElement?.blur?.());
          await page.evaluate(() => document.querySelectorAll("*").forEach((el) => { if (el.scrollTop) el.scrollTop = 0; }));
          await page.waitForTimeout(400);
        }
        const file = `${shot.nn}-${shot.slug}.jpg`;
        await page.screenshot({ path: join(dir, file), type: "jpeg", quality: 82 });
        const text = await page.evaluate(() => document.body.innerText);
        const bad = text.match(SUSPICIOUS);
        if (bad) problems.push(`${set.name}/${shot.slug}: suspicious text "${bad[0]}"`);
        if (dialogs.length) problems.push(`${set.name}/${shot.slug}: dialog(s) ${JSON.stringify(dialogs)}`);
        if (errors.length) problems.push(`${set.name}/${shot.slug}: page error(s) ${JSON.stringify(errors.slice(0, 2))}`);
        manifest.push({ file: `${set.name}/${file}`, set: set.name, lang: set.lang, theme: set.theme, route: shot.route, persona: shot.persona ?? "signed-out",
          title_ar: shot.title.ar, title_en: shot.title.en, description_en: shot.desc });
        console.log(`  ✓ ${file}`);
      } catch (e) {
        problems.push(`${set.name}/${shot.slug}: ${e.message.split("\n")[0]}`);
        console.log(`  ✗ ${shot.slug}: ${e.message.split("\n")[0]}`);
      }
      await context.close();
    }
  }

  writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
  await browser.close();
  server.close();
  console.log(`\nManifest: ${join(OUT, "manifest.json")} (${manifest.length} shots)`);
  if (problems.length) { console.log("\nProblems:"); problems.forEach((p) => console.log("  - " + p)); }
}

main().catch((e) => { console.error(e); process.exit(1); });
