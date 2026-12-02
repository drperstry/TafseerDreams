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
| `mobile/store/` | Store listing text (ar/en) and how to make screenshots (`mobile/scripts/store-screenshots.mjs`, Playwright on the web export) |

**Public pages:** `/privacy` and `/terms` (`mobile/src/app/privacy.tsx`, `terms.tsx`, content in `mobile/src/lib/legal.ts`, ar + en) are registered in the root stack outside both `Stack.Protected` groups, so they open signed in or out (store listings link `https://<web-domain>/privacy`). Update `legal.ts` whenever the data collected, providers or retention rules change. Icons, splash and `assets/logo.png` are rendered from the vector mark `mobile/assets/brand/mark.svg` by `mobile/scripts/brand/render-brand.mjs` (see `mobile/store/README.md`).

## 3. Data model (main tables)

| Table | Purpose |
|---|---|
| `app_settings` (single row) | Commission %, min price, limits, bank details, `feature_*` switches, refund policies (`sla_grace_hours`, `bundle_refund_mode`) |
| `profiles` | One row per auth user: role (`user`/`mofaser`/`admin`), `locale`, rating, counters, availability, `avg_response_minutes` |
| `mofaser_applications` | Requests to become an interpreter (admin reviews) |
| `services` | Interpreter offerings: kind (text / voice_call), price, SLA hours, express, `max_followups` |
| `orders` | Purchased request: status, payment method, SLA deadline, `first_response_at`, follow-ups, `dream_fulfilled_at`, opt-in `ai_summary` |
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
| `dream_symbols` | «رموز الأحلام» dictionary (admin-curated; generated `name_norm` / `search_key` / `letter` columns) |
| `public_dreams` | «رؤى مفسَّرة» public feed: anonymous snapshot of an answered order (dream + interpreter reply) |
| `call_consents` / `call_recordings` | Consent per participant per call (RLS: own rows, admins) and one row per recorded call (`storage_path` in the private `call-recordings` bucket, `status`); readable by the conversation's members and admins, written only by `calls` |
| `call_sessions` | One per consultation call: `first_user_id`, `started_at`, `ends_at` (purchased minutes, set when both have joined), `ended_at`; written by `calls` |

## 4. Key flows

- **Order:** the app calls `payments` (create order + Stripe PaymentIntent, or a bank-transfer order). `stripe-webhook` checks the PaymentIntent matches the order (id, amount, currency) and marks it paid through the SQL function `activate_order(oid)` (one row-locked, idempotent transaction: conversation + members + dream system message + ledger rows + interpreter notification + `paid`/`due_at`; service role only, errors make Stripe retry); a payment that arrives after the order was cancelled is refunded automatically. The interpreter replies and calls `mark_order_answered`, which notifies the dreamer, then `complete_order` closes it. Orders past their SLA (`paid` after `due_at`, or `in_progress` `app_settings.sla_grace_hours` (default 48) after it) are refunded by `maintenance` through `_shared/refunds.ts`; bank-transfer refunds notify admins to send the money by hand. The refund amount comes from `bundle_refund_cents(oid)`: the full price, or with `bundle_refund_mode = 'unused_only'` only the unused share of a bundle (`round(price × (size − used) / size)`, used = the answered bundle order + credit orders not refunded/cancelled/expired); Stripe gets a partial `amount`, the interpreter's ledger refund is prorated, and unused credits are revoked.
- **Speed tiers:** a paid, single (`bundle_size = 1`) text service can have extra answer-time options in `service_tiers (service_id, hours, price_cents, active)` (RLS: read with the service, write by the owning interpreter/admin; trigger `guard_service_tier` checks `feature_speed_tiers`, the admin-allowed hours `app_settings.speed_tier_hours` (default `{6,24,48}`) and `min_price_cents`). The service's own price/SLA stays the "standard" option. `order/new` shows every option with its full price (after any offer) before paying; `payments` takes `tier_hours`, prices it from the tier row (`_shared/pricing.ts` `resolveTierPrice`, never the client) and stores `orders.tier_hours`; `guard_order_tier` re-checks on insert (no tier with credits/free, price never above the tier). `activate_order` sets `due_at = paid time + tier_hours` (else the service SLA). Tiers never combine with bundles, bundle credits or the daily free quota (free services have no tiers). When a text order that missed its deadline goes `refund_pending → refunded`, trigger `orders_offer_reassign` notifies the dreamer (`data.type = reassign`) → `/order/new?reassign=<order>`: the dream is prefilled and other interpreters are listed from `suggest_mofasers`; the dreamer pays again, nothing moves automatically.
- **Mada / Moyasar (KSA):** `payment_method = 'mada'` (switch `feature_mada`, off by default, enforced by the `orders_payment_provider` insert trigger, which also sets `orders.payment_provider` = `stripe` / `moyasar` / `bank` from the method). `payments` creates a Moyasar hosted invoice (halalas, SAR only, ≥ 1 SAR, expires after 110 min so it dies before housekeeping cancels the order; `callback_url` = `moyasar-webhook?order=<id>&token=<HMAC-SHA256(secret, order id)>`, so the raw secret never appears in a URL, `success_url`/`back_url` = the app's `/orders` with `pay_order` + `moyasar=success|back`) and stores its id in `orders.provider_payment_id` (write-once, `orders_provider_id_guard`). The app opens the `checkout_url` with expo-web-browser (native) or a page redirect (web, `hosted-pay.web.ts`); on return it calls `sync_moyasar` once (no polling) or `cancel_pending` when the dreamer left without paying (which activates instead if the invoice turns out paid, else cancels the invoice). `moyasar-webhook` accepts `payment_paid` / `payment_failed` / `payment_refunded` (with the shared secret in the body) and the invoice callback (with a token valid only for its own order), all compared in constant time, takes just the invoice id from the body, re-fetches the invoice with the secret key and activates only when it is our stored invoice with the full amount, SAR, matching `metadata.order_id` and a paid payment (`_shared/moyasar-core.ts`, unit-tested); a payment on a cancelled order is refunded (also when a cancel wins the race against activation: `activateOrder` returns the final status), a failed attempt changes nothing, a dashboard refund on a live order alerts admins. Refunds (`_shared/refunds.ts`) first claim the order (`orders.refund_started_at`, conditional update, so concurrent refunds can't pay out twice; released and re-queued as `refund_pending` if the provider call fails), then call `POST /payments/{id}/refund` with the (bundle-prorated) amount, minus what was already refunded. Moyasar has no Connect-style split: interpreter payouts for mada orders are manual, like bank transfers.
- **Notifications:** any SQL/Edge code inserts into `notifications`. The `notifications_localize` trigger (BEFORE INSERT) translates system texts for `locale='en'`. The `notifications_push` trigger (AFTER INSERT, via pg_net) calls `push` with `dispatch`, which sends through Expo Push. Rows with `data.silent='true'` are not pushed. Chat messages collapse: while the recipient has an unread `message` notification for the same chat from the last 10 minutes, `notify_new_message` updates its body instead of inserting (so no new push).
- **Offers & broadcasts:** the offer daily cap (`max_offers_per_day`) and expiry (future, ≤ 30 days) are checked by the `offers_daily_limit` BEFORE INSERT trigger under an advisory lock. Admins broadcast with the RPC `admin_broadcast(audience, title, body, target)`: one statement writes the `broadcasts` row and all inbox rows (silent), then one pg_net call asks `push` (`dispatch_broadcast`, service only) to send Expo pushes in batches of 100.
- **Rate limits (SQL):** `add_complaint_message` notifies admins at most once per 10 minutes per complaint (`complaints.admins_notified_at`) and allows 30 user messages per day; `open_support_ticket` allows 5 open tickets per user and trims the subject to 160 characters.
- **Profile privacy:** clients (`anon`, `authenticated`) have column-level SELECT on `profiles` without `stripe_account_id` and `commission_override`; the app selects `PROFILE_COLUMNS` (never `*`). `my_payout_status()` returns `{connected}` for the own user, `admin_commission_overrides(ids)` serves the admin user list. A new `profiles` column must be added to the grant list in a migration.
- **Unread badges:** a single RPC, `my_unread_counts()`, with no polling.
- **Feature switches:** `app_settings.feature_*`, `require_feature()` and guard triggers on inserts. The app hides switched-off features through `useFeatures()`.
- **Complaints:** `open_complaint` / `add_complaint_message` / `set_complaint_status`. A trigger then notifies the user and calls `whatsapp` to send the message. Inbound WhatsApp goes through the `whatsapp` webhook to `whatsapp_inbound()`.
- **Calls:** `calls` issues a LiveKit token scoped to one room, with a TTL equal to the purchased minutes.
- **AI summary (opt-in, `feature_ai_summary`, off by default):** the dreamer can tick «ملخص آلي للمفسر» on the request screen; `payments` stores `orders.ai_summary_opt_in`. The `orders_ai_summary` trigger (AFTER UPDATE OF status → `paid`, switch on, no summary yet) makes one pg_net call to `ai-summary`, which sends the dream text to the Anthropic Messages API (cheapest current model, low effort, 500 max tokens, 20s timeout) and stores a short structured summary (symbols, emotions, people, setting; not an interpretation) in the dreamer's language in `orders.ai_summary` / `ai_summary_at`, only if still empty (idempotent). Readable through `orders_read` (dreamer, interpreter, admins; accepted: it is the dreamer's own text); the app shows it only to the interpreter/admin as a collapsible card in the chat. The dream text is never logged.
- **Admin analytics:** `admin_analytics(days)` (admins only, one call per screen load) returns totals for the last N Makkah days (orders by status, GMV, net revenue, commission, refunds, new users/interpreters, active interpreters, avg first reply, open/overdue complaints) and a daily series of paid orders + gross sales; uses `orders_created_idx`. Screen: Manage → Analytics (7/30/90 days, pull to refresh, bar chart from plain Views).
- **Web payments:** on the web build `lib/pay.web.tsx` opens the Stripe Payment Element (`@stripe/stripe-js` + `@stripe/react-stripe-js`) on the same PaymentIntent `client_secret` that `payments` returns, and calls `confirmPayment` with `redirect: 'if_required'` (3-D Secure runs in Stripe's frame). Methods that need a full redirect come back to `/orders?pay_order=<id>&redirect_status=…`; a failed one calls `cancel_pending`. The webhook still activates the order; nothing is activated by the client. Native code (`lib/pay.tsx`) never imports the web packages.
- **Web push:** `web_push_subscriptions` (endpoint PK, `p256dh`, `auth`, RLS own rows) is filled by `claim_web_push(endpoint, p256dh, auth)` (SECURITY DEFINER, hands an endpoint over to the signed-in user, https only) from `lib/push.web.ts`, which registers `/sw.js` (from `mobile/public`), asks for permission on the first tap after sign-in and subscribes with `EXPO_PUBLIC_VAPID_PUBLIC_KEY`. Sign-out deletes the row and unsubscribes. `_shared/push.ts` → `pushToWeb` sends to the same users as Expo push via `_shared/webpush.ts` (VAPID ES256 JWT + RFC 8291 aes128gcm on WebCrypto, 10s timeout; 404/410 rows deleted). The payload carries `url` from `_shared/notification-path.ts` (kept equal to the app's `lib/notification-path.ts` by a unit test) and `tag` = conversation id; the service worker focuses an open tab and asks it to navigate, or opens the URL.
- **Call recording (owner decision 2026-12-02, switch `feature_call_recording`, on by default):** a call token needs `consent: true`; the app shows «هذه المكالمة مسجّلة» and asks every participant before connecting, and `calls` stores the consent in `call_consents`. When both participants have consented within 30 minutes, `calls` starts a LiveKit audio-only room-composite egress (`_shared/recording.ts`) that uploads an `.ogg` to the private Storage bucket `call-recordings` through Supabase's S3 API (`RECORDING_S3_*` secrets); the recording stops when the room ends (both leave, or the purchased minutes end and the room is deleted). Members and admins list recordings under RLS and play them through 10-minute signed URLs (`calls` action `recording_url`). `housekeeping` wakes `maintenance` when recordings are older than `app_settings.audio_retention_days`, which deletes the files and rows. Without the recording secrets calls still work, unrecorded.
- **Calls:** `calls` issues a LiveKit token scoped to one room. For consultations the first token opens a waiting `call_sessions` row via `start_call_session(conv, minutes, member)` (no clock yet, a 30-minute join token); the first token for the other participant starts the purchased minutes (ends_at = now + minutes), so waiting for the interpreter never uses up the call; later tokens get only the remaining time as TTL and are refused once it is used up. The `tafseer-end-overdue-calls` cron job (every minute, pure SQL `end_overdue_calls()`) calls `calls` with `action: end_overdue` (service only) only when a session is past `ends_at`; it deletes the LiveKit room with `RoomServiceClient` (`LIVEKIT_URL` as https host, `LIVEKIT_API_KEY`/`SECRET`), which disconnects everyone, and sets `ended_at`.
- **Language:** the app stores its language in AsyncStorage and keeps `profiles.locale` in sync on sign-in and when the user switches language.
- **Dream symbols** (`feature_symbols`): admins write `dream_symbols` directly (RLS: admins only; everyone, anon too, reads published rows). `normalize_ar()` (immutable SQL: strips tashkeel/tatweel, unifies أ/إ/آ/ٱ→ا, ى→ي, ة→ه) and `symbol_key()` (also drops a leading «ال») feed stored generated columns; `letter` is the first letter of the key. `search_symbols(q, letter, lim, off)` is security invoker (RLS applies, admins also see drafts), escapes LIKE wildcards and orders prefix matches first, then `sort`, then the key. No seed content: admins curate it in Manage → Manage dream symbols.
- **Public feed** (`feature_public_feed`): after an order is `answered`/`completed`, the dreamer calls `share_to_public_feed(oid)` (security definer). It refuses when the interpreter turned off `profiles.allow_public_feed` (default true, set in Profile), snapshots `orders.dream_text` and the interpreter's own text messages in that order's chat (joined, capped at 6000 chars), masks both with `mask_contact_info()` and queues the post for review (re-sharing refreshes the snapshot and goes back to review). `review_public_dream()` (admins) publishes/rejects and notifies the dreamer (and the interpreter on publish; English via the `notifications_feed_en` trigger). `delete_my_public_dream()` withdraws. `user_id` is not in the column grants; approved posts are hidden again if the switch is off or the interpreter opts out (`feed_allowed()` in the RLS policy).
- **Store compliance** (migration 27, checklist in `mobile/store/COMPLIANCE.md`): *Sign in with Apple* on iOS (`lib/apple.ts`: native sheet with a SHA-256 nonce → `signInWithIdToken({ provider: "apple" })`, Apple's name saved to `display_name` on the first sign-in; `lib/apple.web.ts` + `AppleSignInButton.web.tsx` hide it on the web; switch `feature_apple_signin`, app-side like Google). *Blocking*: `user_blocks (blocker_id, blocked_id)` (RLS: own rows read/delete, admins read; writes via `block_user(target, reason)` / `unblock_user(target)`, admins can't be blocked). `conversation_blocked(conv, uid)` is checked in `before_message_insert` (non-support conversations, admins exempt) and by `calls`; the `orders_block` insert trigger refuses an order between a blocked pair (`payments` maps it to `user_blocked`); `my_conversations()` gains `blocked` (preview hidden, unread 0); `my_blocked_users()` feeds Profile → Blocked users (anonymous dreamers stay nameless). A block also inserts a `reports` row; the new `reports_notify` trigger alerts admins on every report (`type: report` → `/admin/users?tab=reports`, English via `notifications_report_en`). *Age gate*: `profiles.terms_accepted_at` (granted to clients; the `profiles_terms_accepted` trigger lets clients set it once, to `now()`), set by `accept_terms()` from `/accept-terms` (the tabs layout redirects there while it is null); `payments` refuses `create_order` with `terms_not_accepted` until it is set. Public pages `/help` (store support URL) and `/delete-account` (store deletion URL; content in `lib/legal.ts`, matching `functions/account`), with optional `EXPO_PUBLIC_SUPPORT_WHATSAPP` / `EXPO_PUBLIC_SUPPORT_EMAIL` contacts.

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
| `moyasar-webhook` | **no** (shared secret + invoice re-fetched from Moyasar) | Mada / Moyasar invoice payments |
| `push` | no (service-role checked) | `dispatch`, `dispatch_broadcast` (service), `offer` (cap enforced in SQL) |
| `passkey` | no | WebAuthn register/login |
| `calls` | yes | LiveKit tokens, `end_overdue` (service: delete overdue rooms) |
| `account` | yes | Account deletion |
| `maintenance` | service | SLA refunds, cleanup |
| `whatsapp` | **no** (Meta signature-verified) | Complaint bridge |
| `ai-summary` | service | Opt-in AI dream summary (woken by the `orders_ai_summary` trigger) |

Deploy:
```bash
supabase functions deploy payments push passkey calls account maintenance
supabase functions deploy stripe-webhook moyasar-webhook whatsapp ai-summary --no-verify-jwt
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
