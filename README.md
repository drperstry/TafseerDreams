# Tafseer — Dream Interpretation Platform (iOS, Android & Web)

> Working name: **Tafseer**. You can change it later in one place: `EXPO_PUBLIC_APP_NAME` (or `APP_NAME` in `mobile/app.config.ts`). Admins can also set `app_name` in Settings.

This is a marketplace that connects **dreamers (normal users)** with **interpreters (مفسرين)**, with an **admin** running it.

| Role | Can do |
|---|---|
| **User** | Sign up with email OTP or passkey. Browse/search/sort interpreters (rating, price, availability), follow them, buy a service with Apple Pay / Google Pay, chat (text only), take part in live voice calls, rate & review, get refunded automatically if the deadline is missed, open support tickets, apply to become an interpreter |
| **Mofaser** | Set own services & prices (written / live call, SLA hours, express flag), toggle availability, receive requests, chat & call securely, mark as answered, **push offers to followers** (rate-limited), see earnings & ledger, connect a payout account (Stripe Connect), contact the admin privately |
| **Admin** | Only admins grant roles (approve applications or set roles directly), **configure the platform commission %** (global + per-interpreter override), min price, offers/day, retention. Dashboard stats, all orders, refunds, suspend users, handle reports, **push broadcasts to mofasers / users / all / one person**, private channel with every mofaser, support inbox |

## Architecture (chosen for low running cost)

```
Expo (React Native, one codebase) ──► Supabase (Postgres + RLS, Auth OTP, Realtime)
        │                                   │  pg_cron → housekeeping in SQL (no compute cost)
        │                                   └► Edge Functions: payments · stripe-webhook · push · passkey · calls · account · maintenance · whatsapp
        ├─► Stripe Platform Pay (Apple Pay / Google Pay) + Connect (automatic payout split)
        ├─► Expo Push Service (free; APNs + FCM)
        └─► LiveKit (audio-only WebRTC, only for paid voice-call services)
```

See [`docs/COST.md`](docs/COST.md) for the cost breakdown and the cost-saving decisions.

**Docs:** [`docs/TECHNICAL.md`](docs/TECHNICAL.md) (architecture, data model, flows, jobs, deployment, testing) · [`docs/KEYS_SETUP.md`](docs/KEYS_SETUP.md) (every key/secret, where to get it and where to set it).

### Security
- **Row Level Security on every table**. People outside a conversation cannot read its messages, orders, or the user's profile (this is tested in `supabase/tests/flows.sql`).
- Roles, verification, suspension, commission and payout fields can **only** be changed by admins. A database trigger enforces this, not just the UI.
- **No uploads of any kind** (no images, files or voice notes), so there is no storage to leak.
- Calls use WebRTC (DTLS-SRTP). A call token is limited to one room and expires after the purchased minutes.
- Phone numbers, emails and messenger links are **masked automatically** in consultations. This keeps deals on the platform and protects users from scams.
- Session tokens are stored in the Keychain / Keystore (`expo-secure-store`). Users can create passkeys (WebAuthn).
- Users can report messages. Admins see reports and can suspend accounts.
- Account deletion is available in the app (an App Store requirement).

## Repository layout
```
mobile/                 Expo app (expo-router, TypeScript)
  src/app/(auth)        email OTP + passkey sign-in
  src/app/(tabs)        role-aware tabs (home / orders / chats / manage / profile)
  src/app/chat, call    secure text chat and LiveKit voice calls
  src/app/manage        mofaser: services & prices, offers to followers, earnings
  src/app/admin         applications, users/roles/commission, orders/refunds, broadcast, settings
supabase/migrations     schema, RLS, triggers, RPCs, cron
supabase/functions      Edge Functions (Deno)
supabase/tests          SQL behaviour tests (RLS + flows)
tests/                  unit tests (pricing, masking)
ROADMAP.md              living feature tracker (updated by the 3-hourly improvement routine)
```

## Setup

### 1. Supabase
> Full list of keys, where to get each one and where to set it: [`docs/KEYS_SETUP.md`](docs/KEYS_SETUP.md).

```bash
npm i -g supabase
supabase link --project-ref <ref>
supabase db push                      # applies migrations
# Vault secrets used by pg_cron / triggers to call functions:
#   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
#   select vault.create_secret('<service-role-key>', 'service_role_key');
supabase secrets set STRIPE_SECRET_KEY=sk_... STRIPE_WEBHOOK_SECRET=whsec_... \
  LIVEKIT_URL=wss://<x>.livekit.cloud LIVEKIT_API_KEY=... LIVEKIT_API_SECRET=... \
  PASSKEY_RP_ID=tafseer.app PASSKEY_RP_NAME=Tafseer \
  PASSKEY_ORIGINS="https://tafseer.app,android:apk-key-hash:<hash>" \
  APP_LINK_BASE=tafseer:// EXPO_ACCESS_TOKEN=...
supabase functions deploy payments push passkey calls account maintenance
supabase functions deploy stripe-webhook moyasar-webhook whatsapp --no-verify-jwt
```
In Auth → Email Templates, make the "Magic Link" template show `{{ .Token }}` so users get a 6-digit code.

**Create the first admin:** sign up in the app, then run this once in the SQL editor:
`update profiles set role='admin' where id=(select id from auth.users where email='you@example.com');`
After that, admins assign every other role inside the app.

### Phone sign-in over WhatsApp
- Supabase → Auth → Providers → Phone: enable it and pick **Twilio**. Use a Twilio account that has an approved **WhatsApp sender**. The app sends the code with `channel: "whatsapp"` and offers SMS as a fallback.
- Any country works. Numbers are normalised to E.164 (a Saudi `05…` becomes `+9665…`).

### WhatsApp complaints (Meta WhatsApp Cloud API)
- `supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... WHATSAPP_VERIFY_TOKEN=<any random string> WHATSAPP_APP_SECRET=...`
- In Meta → WhatsApp → Configuration, set the webhook URL to `https://<ref>.supabase.co/functions/v1/whatsapp` with the same verify token, and subscribe to `messages`.
- Create and get approval for a template named `complaint_update` (Arabic) whose body has two variables: `{{1}}` the complaint number and `{{2}}` the message. It is used when the customer has not written in the last 24h.
- Customers can open a complaint by messaging the business number. Their messages are added to their open complaint. Admin replies and status changes (in the app → Manage → Complaints) are sent back on WhatsApp.

### Bank transfer
- In the app → Manage → Settings, fill in the bank name, account name and IBAN. Dreamers see them at checkout, send the transfer, then enter the sender name and reference.
- Admins confirm or reject in Manage → All orders → Bank transfers. Confirming starts the order. Unconfirmed transfers are cancelled after 72h.
- Interpreter payouts and refunds for bank-transfer orders are done manually (no Stripe).

### 2. Stripe (Apple Pay / Google Pay / card)
- Create an Apple Merchant ID and upload the Stripe CSR in the Stripe Dashboard (Apple Pay settings).
- Turn on Connect (Express) so mofasers get paid out automatically.
- Add a webhook to `https://<ref>.supabase.co/functions/v1/stripe-webhook` for these events: `payment_intent.succeeded`, `payment_intent.canceled`, `charge.dispute.created`.
- App Store: consultations are *real-time person-to-person services* (guideline 3.1.3(d)), so Apple Pay can be used instead of In-App Purchase.
- Saudi alternative: Moyasar (mada, Visa/Mastercard, Apple Pay, STC Pay) is built in as an extra method behind the `feature_mada` switch — see docs/KEYS_SETUP.md.

### 3. Passkeys
Host `https://<PASSKEY_RP_ID>/.well-known/apple-app-site-association` (with `webcredentials.apps: ["<TEAMID>.app.tafseer.mobile"]`) and `/.well-known/assetlinks.json` for Android.

### 4. App
```bash
cd mobile && cp .env.example .env   # fill in keys
npx eas-cli build --profile development --platform all   # native modules require a dev build (not Expo Go)
npx expo start --dev-client
```

### 5. Web app on Vercel
The same Expo app is exported as a single-page web app (`vercel.json` at the repo root does the setup).
1. Import the repo in Vercel and keep the **root directory as the repo root**. Install, build and output settings come from `vercel.json` (`mobile/dist`).
2. Add these environment variables in Vercel (they are baked in at build time): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and optionally `EXPO_PUBLIC_APP_NAME`.
3. In Supabase → Auth → URL configuration, add the Vercel domain to the allowed redirect URLs.
4. Passkeys on the web: add the web origin to the `PASSKEY_ORIGINS` function secret (comma-separated, e.g. `https://tafseer.app,https://<project>.vercel.app`). The browser only accepts the passkey when the page runs on `PASSKEY_RP_ID` or a subdomain of it, so point your custom domain at Vercel. Files in `mobile/public/` (for example `.well-known/apple-app-site-association`) are published with the site.

What works on the web: sign-in (email code and passkeys), browsing, free requests, chat, reviews, live voice calls (in the browser through `livekit-client`), the notifications list, and all admin screens. Not on the web yet: paying with Apple Pay or Google Pay (paid requests show "Payment is available in the mobile app") and push notifications.

Build locally with `cd mobile && npm run build:web`, which writes to `mobile/dist`.

## Admin feature switches
Admin → Settings → **Features** turns the main features on or off: new requests, written interpretations, live calls, express services, offers to followers, following, reviews, interpreter applications, support tickets and passkeys. Each switch is a `feature_*` column on `app_settings`. SQL triggers enforce it, so a switched-off feature is blocked for every client, including Edge Functions using the service role, and the app hides it. A change takes effect at once on the server. The app picks it up when it next opens or returns to the foreground.

## Testing
```bash
npm test                         # unit tests (pricing, commission rounding, contact masking)
npm run typecheck                # mobile TypeScript
cd supabase/functions && deno check */index.ts
PGHOST=... PGUSER=postgres supabase/tests/run.sh   # RLS + business-flow tests on plain Postgres
cd mobile && npm run build:web   # web export (what Vercel runs)
```

## Researched competitors
These apps were reviewed for feature parity: بشرى (separate interpreter app), تفسير رؤياي (best-interpreter matching, text + voice), Tafseer AI, تفسير الأحلام المباشر (express 6h vs 24h pricing), Dream (bookable call packages), Ahlami, AL MOABAR (question bundles).
Differences in this app: one app for all roles; per-interpreter pricing with an **express SLA and automatic refunds**; **offers pushed to followers**; anonymous mode; contact-info masking; built-in support and admin channels; passkeys.
