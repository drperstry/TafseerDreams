# Project notes for Claude

- Mobile app: `mobile/` (Expo SDK 58, expo-router, TS). Read `mobile/AGENTS.md`. Typecheck: `cd mobile && npx tsc --noEmit`. Install native deps with `npx expo install` (add `--legacy-peer-deps` for npm i of livekit pkgs).
- Backend: `supabase/migrations` (add NEW migration files, never edit applied ones), `supabase/functions` (Deno; `deno check */index.ts`).
- Tests: `npm test` (vitest), `supabase/tests/run.sh` (needs local Postgres; run as postgres user).
- Strings: add to both `ar` and `en` in `mobile/src/lib/i18n.ts`.
- Cost rule: prefer SQL triggers/RPCs over Edge Function calls; no polling; realtime only on open screens.
- Track work in `ROADMAP.md` (tick items + changelog line).
- Owner decision: NO image or file uploads of any kind (no avatar/photo upload, no voice notes). Chat is text-only; live voice calls (LiveKit) stay. Do not add upload features or roadmap items for them.
- Owner decision (2026-12-02): live voice calls ARE recorded and kept for both participants and admins (server-side LiveKit Egress to the private `call-recordings` bucket), always with each participant's explicit consent before the call (`feature_call_recording`). This is not a user upload; keep the consent step and the privacy texts in sync.
- Feature switches: `app_settings.feature_*` (admin-editable), enforced in SQL (`require_feature`), read in the app with `useFeatures()`. A new main feature gets a switch.
- Web/Vercel: `cd mobile && npm run build:web` must keep working. Native-only modules (Stripe RN, LiveKit RN, passkey, expo-notifications) go behind `*.web.ts(x)` platform files. Never import them directly from shared code.
- Design: brand colours from the «رموز الرؤى» logo (teal + steel blue), neutral for women and men. Use tokens from `mobile/src/lib/theme.ts` (no hard-coded colours), the shared components in `components/ui.tsx` (Card, Button, Chip, Badge, Hero), and Ionicons (`@expo/vector-icons`) for icons rather than emoji. Every screen must look right in both light and dark mode.
