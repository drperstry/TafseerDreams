# Project notes for Claude

- Mobile app: `mobile/` (Expo SDK 58, expo-router, TS). Read `mobile/AGENTS.md`. Typecheck: `cd mobile && npx tsc --noEmit`. Install native deps with `npx expo install` (add `--legacy-peer-deps` for npm i of livekit pkgs).
- Backend: `supabase/migrations` (add NEW migration files, never edit applied ones), `supabase/functions` (Deno; `deno check */index.ts`).
- Tests: `npm test` (vitest), `supabase/tests/run.sh` (needs local Postgres; run as postgres user).
- Strings: add to both `ar` and `en` in `mobile/src/lib/i18n.ts`.
- Cost rule: prefer SQL triggers/RPCs over Edge Function calls; no polling; realtime only on open screens.
- Track work in `ROADMAP.md` (tick items + changelog line).
- Owner decision: NO image or file uploads (no avatar/photo upload). Do not add upload features or roadmap items for them.
