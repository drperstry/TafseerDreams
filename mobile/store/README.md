# Store assets

| What | Where |
|---|---|
| Listing text (name, subtitle, promo, description, keywords, category, URLs) | `listing.ar.md`, `listing.en.md` |
| Privacy policy / terms of use | In the app at `/privacy` and `/terms` (public, no sign-in). Content: `src/lib/legal.ts` |
| Support URL / account deletion URL | `/help` and `/delete-account` (public, no sign-in) |
| Store review compliance, App Privacy + Data safety answers, App Review notes | `COMPLIANCE.md` |
| App icon (iOS, 1024x1024, no transparency) | `assets/icon.png` |
| Android adaptive icon (1024x1024 foreground / background / monochrome) | `assets/android-icon-*.png` |
| Splash (expo-splash-screen, light `#F4F8FA` / dark `#0E161C` = theme `bg`) | `assets/splash-icon.png`, config in `app.config.ts` |
| Web favicon | `assets/favicon.png` |

All icons are generated from the vector mark `assets/brand/mark.svg` (an open book
under a mihrab arch, on the brand teal gradient) by `node scripts/brand/render-brand.mjs`,
which also writes `assets/logo.png` (used in the app and on the posters), and
`node scripts/seo/render-web-icons.mjs` (web icons and link preview). Edit the SVG, then
re-run both scripts. No stars, moons, eyes or other sky/zodiac motifs (owner decision).

Privacy URL for both stores: `https://<web-domain>/privacy` (the Vercel web build;
`vercel.json` rewrites every path to the SPA, so the route works on direct visits).
When the app's behaviour changes (new data, provider or retention rule), update
`src/lib/legal.ts` in both languages and the "last updated" date.

## Screenshots

Public screens (sign-in, privacy, terms) in Arabic and English, light and dark:

```bash
cd mobile
npm run build:web
node scripts/store-screenshots.mjs     # needs Playwright + Chromium
rm -rf dist
```

Output: `store/screenshots/<device>/<locale>-<theme>-<screen>.png` (git-ignored; 24 PNGs, ~16 MB)

| Device folder | Size | Used for |
|---|---|---|
| `ios-6.7` | 1290x2796 (430x932 @3x) | App Store 6.7"/6.9" iPhone (required set) |
| `android` | 1080x1920 (360x640 @3x) | Google Play phone screenshots |

**Signed-in screens** (interpreter list, request form, chat, orders, stories) need
a configured backend and test accounts: build the web export with
`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` pointing at a
staging project seeded with demo interpreters, sign in as a test dreamer and
capture them the same way (e.g. extend `SCREENS` in the script after a scripted
sign-in), or take them on a simulator/device (`xcrun simctl io booted screenshot`,
`adb exec-out screencap -p`). Use demo data only; never real users' dreams or names.

Stores want 3 to 10 screenshots per language. Upload the Arabic set to the Arabic
localization and the English set to the English one.

## Posters and promotion

- `screenshots-poster/ios-6.7/` (1290×2796) and `screenshots-poster/android/` (1080×1920): store screenshots styled as posters (headline + real app screen), 6 per language (`NN-ar.jpg`, `NN-en.jpg`). Upload these in App Store Connect / Google Play in this order.
- `promo/social/`: social-media posters in Arabic and English (feed 1080×1080, portrait 1080×1350, story 1080×1920), with ready-to-paste captions in `promo/social-posts.md`.

Regenerate (no backend needed):

```bash
cd mobile
EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co EXPO_PUBLIC_SUPABASE_ANON_KEY=demo-anon \
  npx expo export -p web --clear --output-dir /tmp/demo-dist
node scripts/demo/capture-all.mjs --dist /tmp/demo-dist --out /tmp/demo-shots   # every screen, mocked data
node scripts/promo/render-posters.mjs /tmp/demo-shots                           # posters + store screenshots
```
