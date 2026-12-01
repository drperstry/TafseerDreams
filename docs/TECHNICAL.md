# Technical documentation

Dream-interpretation marketplace: dreamers order interpretations from interpreters (مفسرين), and admins run the platform.
One Expo app covers iOS, Android and the web, with Supabase behind it. Keys and accounts: see [`KEYS_SETUP.md`](KEYS_SETUP.md). Cost design: see [`COST.md`](COST.md).

## 1. Architecture

```
Expo app (mobile/, expo-router, TypeScript)  ── iOS · Android · Web (Vercel)
   │  supabase-js (RLS-protected queries + RPCs), Realtime only on the open chat
   ▼
Supabase
   ├─ Postgres: tables + RLS + triggers + RPCs (most business logic lives here)
   ├─ pg_cron: SQL jobs (housekeeping, SLA, response times)
   ├─ pg_net: triggers call Edge Functions only when needed (push, WhatsApp, maintenance)
   ├─ Auth: email OTP, phone OTP (Twilio WhatsApp/SMS), Google OAuth, passkeys
   └─ Edge Functions (Deno): payments · stripe-webhook · push · passkey · calls · account · maintenance · whatsapp
External: Stripe (Connect, Apple/Google Pay) · Expo Push (APNs/FCM) · LiveKit (audio calls) · Meta WhatsApp Cloud API
```

**Principles** (also in `CLAUDE.md`):
- **SQL first.** Prefer triggers and RPCs over Edge Function calls. Don't poll. Use Realtime only on open screens.
- **Security in the database.** RLS is on every table, protected profile fields are guarded by triggers, and feature switches are enforced in SQL.
- **No uploads of any kind** (owner decision). Chat is text-only; live voice calls stay.
- Native-only modules sit behind `*.web.ts(x)` platform files so the web build keeps working.

## 2. Repository layout

| Path | Contents |
|---|---|
| `mobile/src/app/` | Screens (expo-router): `(auth)`, `(tabs)`, `chat`, `call`, `order`, `manage`, `admin`, `complaints`, `stories`, … |
| `mobile/src/lib/` | `supabase.ts` client, `auth.tsx` (session + profile), `features.tsx` (`useFeatures()`), `i18n.ts` (ar/en), `theme.ts` (tokens), payment/call/passkey/push adapters (+ `.web` variants) |
| `mobile/src/components/ui.tsx` | Shared UI: Card, Button, Chip, Badge, Hero |
| `supabase/migrations/` | Ordered SQL migrations. **Add new files; never edit applied ones** |
| `supabase/functions/` | Edge Functions + `_shared/` (http, stripe, push, refunds) |
| `supabase/tests/` | `flows.sql` behaviour tests + `stubs.sql` (Supabase stubs for plain Postgres) + `run.sh` |
| `tests/` | Vitest unit tests (pricing, masking, phone, i18n completeness) |
| `vercel.json` | Web build (`mobile/dist`) |
| `.github/workflows/` | CI |

## 3. Data model (main tables)

| Table | Purpose |
|---|---|
| `app_settings` (single row) | Commission %, min price, limits, bank details, `feature_*` switches, refund policies (`sla_grace_hours`, `bundle_refund_mode`) |
| `profiles` | One row per auth user: role (`user`/`mofaser`/`admin`), `locale`, rating, counters, availability, `avg_response_minutes` |
| `mofaser_applications` | Requests to become an interpreter (admin reviews) |
| `services` | Interpreter offerings: kind (text / voice_call), price, SLA hours, express, `max_followups` |
| `orders` | Purchased request: status, payment method, SLA deadline, `first_response_at`, follow-ups, `dream_fulfilled_at` |
| `conversations`, `conversation_members`, `messages` | Text chat (order, support, admin channel). Contact info masked by trigger |
| `ledger_entries` | Earnings/commission ledger |
| `follows`, `reviews`, `offers`, `broadcasts` | Social, ratings (with interpreter reply), offers to followers, admin broadcasts |
| `notifications`, `push_tokens` | In-app notifications; insert → push dispatch |
| `passkey_credentials`, `passkey_challenges` | WebAuthn |
| `reports` | Reported messages |
| `profile_views` | Deduplicated per viewer per day |
| `complaints`, `complaint_messages` | Complaints in-app + WhatsApp, SLA escalation |
| `fulfilled_stories`, `story_favorites`, `story_reads` | «رؤى تحققت» public stories |
| `call_slots` | Interpreter-published call times, booked by dreamers |
| `call_sessions` | One per consultation call: `started_at`, `ends_at` (purchased minutes), `ended_at`; written by `calls` |

## 4. Key flows

- **Order:** the app calls `payments` (create order + Stripe PaymentIntent, or a bank-transfer order). `stripe-webhook` checks the PaymentIntent matches the order (id, amount, currency) and marks it paid through the SQL function `activate_order(oid)` (one row-locked, idempotent transaction: conversation + members + dream system message + ledger rows + interpreter notification + `paid`/`due_at`; service role only, errors make Stripe retry); a payment that arrives after the order was cancelled is refunded automatically. The interpreter replies and calls `mark_order_answered`, which notifies the dreamer, then `complete_order` closes it. Orders past their SLA (`paid` after `due_at`, or `in_progress` `app_settings.sla_grace_hours` (default 48) after it) are refunded by `maintenance` through `_shared/refunds.ts`; bank-transfer refunds notify admins to send the money by hand. The refund amount comes from `bundle_refund_cents(oid)`: the full price, or with `bundle_refund_mode = 'unused_only'` only the unused share of a bundle (`round(price × (size − used) / size)`, used = the answered bundle order + credit orders not refunded/cancelled/expired); Stripe gets a partial `amount`, the interpreter's ledger refund is prorated, and unused credits are revoked.
- **Notifications:** any SQL/Edge code inserts into `notifications`. The `notifications_localize` trigger (BEFORE INSERT) translates system texts for `locale='en'`. The `notifications_push` trigger (AFTER INSERT, via pg_net) calls `push` with `dispatch`, which sends through Expo Push. Rows with `data.silent='true'` are not pushed. Chat messages collapse: while the recipient has an unread `message` notification for the same chat from the last 10 minutes, `notify_new_message` updates its body instead of inserting (so no new push).
- **Offers & broadcasts:** the offer daily cap (`max_offers_per_day`) and expiry (future, ≤ 30 days) are checked by the `offers_daily_limit` BEFORE INSERT trigger under an advisory lock. Admins broadcast with the RPC `admin_broadcast(audience, title, body, target)`: one statement writes the `broadcasts` row and all inbox rows (silent), then one pg_net call asks `push` (`dispatch_broadcast`, service only) to send Expo pushes in batches of 100.
- **Rate limits (SQL):** `add_complaint_message` notifies admins at most once per 10 minutes per complaint (`complaints.admins_notified_at`) and allows 30 user messages per day; `open_support_ticket` allows 5 open tickets per user and trims the subject to 160 characters.
- **Profile privacy:** clients (`anon`, `authenticated`) have column-level SELECT on `profiles` without `stripe_account_id` and `commission_override`; the app selects `PROFILE_COLUMNS` (never `*`). `my_payout_status()` returns `{connected}` for the own user, `admin_commission_overrides(ids)` serves the admin user list. A new `profiles` column must be added to the grant list in a migration.
- **Unread badges:** a single RPC, `my_unread_counts()`, with no polling.
- **Feature switches:** `app_settings.feature_*`, `require_feature()` and guard triggers on inserts. The app hides switched-off features through `useFeatures()`.
- **Complaints:** `open_complaint` / `add_complaint_message` / `set_complaint_status`. A trigger then notifies the user and calls `whatsapp` to send the message. Inbound WhatsApp goes through the `whatsapp` webhook to `whatsapp_inbound()`.
- **Calls:** `calls` issues a LiveKit token scoped to one room. For consultations the first token opens a `call_sessions` row via `start_call_session()` (ends_at = now + purchased minutes); later tokens get only the remaining time as TTL and are refused once it is used up. The `tafseer-end-overdue-calls` cron job (every minute, pure SQL `end_overdue_calls()`) calls `calls` with `action: end_overdue` (service only) only when a session is past `ends_at`; it deletes the LiveKit room with `RoomServiceClient` (`LIVEKIT_URL` as https host, `LIVEKIT_API_KEY`/`SECRET`), which disconnects everyone, and sets `ended_at`.
- **Language:** the app stores its language in AsyncStorage and keeps `profiles.locale` in sync on sign-in and when the user switches language.

## 5. Scheduled jobs (pg_cron, pure SQL)

| Job | Schedule | Does |
|---|---|---|
| `tafseer-housekeeping` | every 15 min | Expiries, cleanup; wakes `maintenance` only when refunds are pending |
| `tafseer-daily` | 03:17 daily | Daily cleanup |
| `tafseer-response-times` | 02:37 daily | `refresh_response_times()` → `profiles.avg_response_minutes` |
| `tafseer-complaint-sla` | hourly at :07 | `escalate_stale_complaints()` (24h no admin reply) |
| `tafseer-end-overdue-calls` | every minute | `end_overdue_calls()`: wakes `calls` (`end_overdue`) only when a call session ran past its end |

## 6. Edge Functions

| Function | JWT | Purpose |
|---|---|---|
| `payments` | yes | Create order/PaymentIntent, bank transfer confirm/reject, Connect onboarding, admin refunds |
| `stripe-webhook` | **no** (signature-verified) | Stripe events |
| `push` | no (service-role checked) | `dispatch`, `dispatch_broadcast` (service), `offer` (cap enforced in SQL) |
| `passkey` | no | WebAuthn register/login |
| `calls` | yes | LiveKit tokens, `end_overdue` (service: delete overdue rooms) |
| `account` | yes | Account deletion |
| `maintenance` | service | SLA refunds, cleanup |
| `whatsapp` | **no** (Meta signature-verified) | Complaint bridge |

Deploy:
```bash
supabase functions deploy payments push passkey calls account maintenance
supabase functions deploy stripe-webhook whatsapp --no-verify-jwt
```

## 7. Deployment

1. **Database:** `supabase link --project-ref <ref> && supabase db push`, then set the Vault secrets (see KEYS_SETUP).
2. **Functions:** set the secrets, then deploy (above).
3. **Mobile:** `cd mobile && cp .env.example .env`, then `npx eas-cli build --profile production --platform all`. Native modules need a dev build, not Expo Go. Ship OTA updates with `eas update`.
4. **Web:** import the repo in Vercel (root = repo root, settings from `vercel.json`) and set the `EXPO_PUBLIC_*` env vars.

## 8. Testing & CI

```bash
npm ci && npm test                                  # vitest unit tests
cd mobile && npm ci --legacy-peer-deps && npx tsc --noEmit
cd mobile && npm run build:web                      # web export
cd supabase/functions && deno check */index.ts
PGHOST=... PGUSER=postgres supabase/tests/run.sh    # applies all migrations + flows.sql
```
`run.sh` creates a throwaway database, loads `stubs.sql` (auth, vault, net, cron stubs, and Supabase-style default table grants so migrations' REVOKEs stick), applies every migration and runs `flows.sql`. Each flow prints `ok N: …`, and the run ends with `ALL FLOW TESTS PASSED`. CI (`.github/workflows/`) runs all of the above on every push and PR, with Postgres 16 as a service.

## 9. Conventions

- **Migrations:** `YYYYMMDDNNNNNN_name.sql`, append-only. Use `security definer set search_path = public` on functions, and revoke execute from `anon`/`authenticated` for internal ones.
- **Strings:** add every string to both `ar` and `en` in `mobile/src/lib/i18n.ts` (a test enforces this).
- **Design:** use tokens from `theme.ts` (no hard-coded colours), the shared components in `ui.tsx`, and Ionicons. Every screen must look right in light and dark mode.
- **New main feature:** add a `feature_*` switch, enforce it in SQL, and read it with `useFeatures()`.
- **Work tracking:** in `ROADMAP.md`, tick the item and add a changelog line.
- **Branches:** `main` is the integration branch. Do work on a feature branch created from `main`, then merge back when CI is green.
