# Keys & secrets setup

This file lists every key, secret and outside account the project uses: where to get it, where to put it, and what stops working without it.
**Never commit real values.** Use `mobile/.env` (git-ignored) locally, Supabase function secrets for the backend, and Vercel / EAS environment variables for builds.

Legend: **Required** = the app does not work without it. **Feature** = only that feature needs it (you can also turn the feature off in Admin → Settings → Features).

---

## 1. Supabase (Required)

| Value | Where to get it | Where to set it |
|---|---|---|
| Project URL `https://<ref>.supabase.co` | Supabase → Project Settings → API | `EXPO_PUBLIC_SUPABASE_URL` (app, Vercel, EAS) + Vault secret `project_url` |
| `anon` public key | Supabase → Project Settings → API | `EXPO_PUBLIC_SUPABASE_ANON_KEY` (app, Vercel, EAS) |
| `service_role` key (**secret**) | Supabase → Project Settings → API | Vault secret `service_role_key` only. Never put it in the app |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected into Edge Functions automatically, so you do not set them yourself.

**Vault secrets.** Run these once in the SQL editor. Triggers and pg_cron use them to call Edge Functions (push dispatch, WhatsApp send, maintenance). Without them, those calls are skipped silently and nothing breaks, but no pushes are sent.
```sql
select vault.create_secret('https://<ref>.supabase.co', 'project_url');
select vault.create_secret('<service-role-key>', 'service_role_key');
```

**Extensions.** Enable `pg_cron` and `pg_net` (Database → Extensions) before `supabase db push`.

**Auth settings.**
- Email: in Auth → Email Templates → Magic Link, show `{{ .Token }}` so users get a 6-digit code (OTP length 6, see `supabase/config.toml`).
- Redirect URLs: add `tafseer://**`, `tafseer://auth-callback` and your web domain(s), e.g. `https://<project>.vercel.app`.

**First admin.** Sign up in the app, then run:
`update profiles set role='admin' where id=(select id from auth.users where email='you@example.com');`

---

## 2. Push notifications (Feature: push)

| Value | Where to get it | Where to set it |
|---|---|---|
| `EAS_PROJECT_ID` | `npx eas-cli init` or expo.dev → project | EAS env / `mobile/.env` (needed for Expo push tokens) |
| `EXPO_ACCESS_TOKEN` (optional, recommended) | expo.dev → Account → Access tokens; turn on "Enhanced push security" | `supabase secrets set EXPO_ACCESS_TOKEN=...` |
| APNs key (iOS) | Apple Developer → Keys → APNs | Uploaded by `eas credentials` (not stored in the repo) |
| FCM V1 service-account JSON (Android) | Firebase → Project settings → Service accounts | Uploaded by `eas credentials` |

Server-side notification texts follow `profiles.locale` (ar/en) automatically.

**Web push (web build, optional).** Browsers get pushes through the Push API with VAPID keys. Without these keys the website simply doesn't ask for notification permission (the in-app bell still works).

| Value | Where to get it | Where to set it |
|---|---|---|
| `VAPID_PUBLIC_KEY` | Generate once: `npx web-push generate-vapid-keys` (prints a base64url public key, 87 chars, and private key, 43 chars) | `supabase secrets set VAPID_PUBLIC_KEY=...` **and** the same value as `EXPO_PUBLIC_VAPID_PUBLIC_KEY` in Vercel / `mobile/.env` |
| `VAPID_PRIVATE_KEY` (**secret**) | Same command | `supabase secrets set VAPID_PRIVATE_KEY=...` (never in the app) |
| `VAPID_SUBJECT` | A contact URL for push services: `mailto:you@yourdomain` or `https://yourdomain` | `supabase secrets set VAPID_SUBJECT=mailto:...` |

iPhone/iPad: web push works only when the site is added to the Home Screen (iOS 16.4+). Changing the key pair makes every browser re-subscribe on its next visit.

---

## 3. Payments: Stripe (Feature: paid requests, Apple Pay / Google Pay / card)

| Value | Where to get it | Where to set it |
|---|---|---|
| Publishable key `pk_...` | Stripe → Developers → API keys | `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` (EAS **and** Vercel: the web build uses it for the Stripe Payment Element) |
| Secret key `sk_...` (**secret**) | Stripe → Developers → API keys | `supabase secrets set STRIPE_SECRET_KEY=...` |
| Webhook signing secret `whsec_...` (**secret**) | Stripe → Webhooks → add endpoint `https://<ref>.supabase.co/functions/v1/stripe-webhook` with events `payment_intent.succeeded`, `payment_intent.canceled`, `charge.dispute.created` | `supabase secrets set STRIPE_WEBHOOK_SECRET=...` |
| Apple Merchant ID, e.g. `merchant.app.tafseer` | Apple Developer → Identifiers → Merchant IDs; upload Stripe's CSR in Stripe → Settings → Apple Pay | `EXPO_PUBLIC_APPLE_MERCHANT_ID` |
| Connect (Express) | Stripe → Connect → enable | Nothing to set; interpreters onboard from the app |
| `APP_LINK_BASE` | Your app scheme, default `tafseer://` | `supabase secrets set APP_LINK_BASE=tafseer://` (Connect return links) |

**Web card payments** use the same keys. For Apple Pay inside the browser, register your web domain in Stripe → Settings → Payment methods → Payment method domains.

**Bank transfer** needs no keys. Admins fill in the bank name, account name and IBAN in Manage → Settings.

---

## 3b. Payments: Mada / Moyasar (Feature: `feature_mada`, off by default)

Saudi payments on Moyasar's hosted page: **mada, Visa/Mastercard, Apple Pay and STC Pay** (whatever your Moyasar account has enabled). The same flow works on iOS, Android and the web: the app opens the Moyasar invoice page and comes back to the orders tab. Prices must be in **SAR** (`app_settings.currency`) and at least 1.00 SAR, otherwise the method answers `mada_unavailable`.

| Value | Where to get it | Where to set it |
|---|---|---|
| Secret key `sk_live_...` / `sk_test_...` (**secret**) | Moyasar Dashboard → Settings → API Keys | `supabase secrets set MOYASAR_SECRET_KEY=...` |
| Webhook secret (**secret**, any long random string you choose, e.g. `openssl rand -hex 32`) | You create it, then paste the same value in Moyasar Dashboard → Settings → Webhooks → Add webhook → *Shared secret* | `supabase secrets set MOYASAR_WEBHOOK_SECRET=...` |
| Webhook | Moyasar Dashboard → Settings → Webhooks: URL `https://<ref>.supabase.co/functions/v1/moyasar-webhook`, method POST, events `payment_paid`, `payment_failed`, `payment_refunded` | Deploy with `supabase functions deploy moyasar-webhook --no-verify-jwt` |
| Publishable key `pk_...` | Not needed (invoices are created server-side) | — |

Then turn on **Admin → Settings → Features → «الدفع بمدى والبطاقات السعودية (ميسر)»**.

How it is secured / assumptions (from Moyasar's API docs; re-check if Moyasar changes them):
- API: `https://api.moyasar.com/v1`, HTTP Basic auth with the secret key as the username and an empty password. Invoices: `POST /invoices` (`amount` in halalas, `currency`, `description`, `callback_url`, `success_url`, `back_url`, `expired_at`, `metadata[order_id]`), `GET /invoices/{id}`, `PUT /invoices/{id}/cancel`; refunds: `POST /payments/{id}/refund` with an optional `amount` (partial).
- Account webhooks carry `secret_token` in the JSON body; the invoice `callback_url` posts the invoice object without it, so the app adds `?order=<order id>&token=<HMAC-SHA256 of the order id with MOYASAR_WEBHOOK_SECRET>` to that URL: the raw secret never appears in a URL, and a token is only valid for its own order. Both are compared in constant time.
- Nothing in the webhook body is trusted except the invoice id: the function re-fetches the invoice with the secret key and activates the order only if it is the invoice stored on the order, for the full amount in SAR, `metadata.order_id` matches, and it has a paid payment. A payment on an order that was already cancelled is refunded automatically.
- If Moyasar asks to verify the webhook (`webhook_verification` event with a code), read the code from Moyasar's webhook attempts list in the dashboard; the function just answers 200.
- Moyasar has no automatic split to interpreters (unlike Stripe Connect): interpreter payouts for mada orders are made by hand, like bank transfers. Refunds (SLA / admin, incl. prorated bundles) go back through Moyasar automatically.

**Rotating** `MOYASAR_WEBHOOK_SECRET`: set the new value in Moyasar and in Supabase at the same time. Invoices created before the change carry a callback token made with the old secret, but the account webhook (`payment_paid`) still reaches the function with the new secret, so those payments are not lost.

---

## 4. Live voice calls: LiveKit (Feature: `feature_voice_calls`)

| Value | Where to get it | Where to set it |
|---|---|---|
| `LIVEKIT_URL` (`wss://<x>.livekit.cloud`) | LiveKit Cloud → project → Settings, or your self-hosted server | `supabase secrets set LIVEKIT_URL=...` |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` (**secret**) | LiveKit Cloud → Settings → Keys | `supabase secrets set LIVEKIT_API_KEY=... LIVEKIT_API_SECRET=...` |

---

## 5. Passkeys (Feature: `feature_passkeys`)

| Value | Example | Where to set it |
|---|---|---|
| `PASSKEY_RP_ID` | `tafseer.app` (your domain) | Function secret **and** `EXPO_PUBLIC_PASSKEY_RP_ID` |
| `PASSKEY_RP_NAME` | `Tafseer` | Function secret |
| `PASSKEY_ORIGINS` | `https://tafseer.app,https://<project>.vercel.app,android:apk-key-hash:<hash>` | Function secret (comma-separated) |

Host `/.well-known/apple-app-site-association` (`webcredentials.apps: ["<TEAMID>.app.tafseer.mobile"]`) and `/.well-known/assetlinks.json` on `PASSKEY_RP_ID`. Files in `mobile/public/.well-known/` are published with the web build.

---

## 6. Google sign-in (Feature: `feature_google_signin`)

1. Google Cloud Console → APIs & Services → Credentials → create an **OAuth client ID** (Web application).
2. Authorised redirect URI: `https://<ref>.supabase.co/auth/v1/callback`.
3. Supabase → Auth → Providers → Google: paste the client ID and client secret.
4. Add `tafseer://auth-callback` and the web domain to the Supabase redirect URLs.

No app-side key is needed: sign-in runs through Supabase OAuth in the browser.

### 6b. Sign in with Apple (Feature: `feature_apple_signin`, iOS only)

App Store Guideline 4.8 requires it because Google sign-in is offered. The iOS app uses the native sheet
(`expo-apple-authentication`) and passes the identity token to `supabase.auth.signInWithIdToken({ provider: "apple" })`,
so **no secret key is needed for the native flow**; the Services ID + key below are only needed if you also want
Apple sign-in on the web (not offered today) and for token revocation.

1. Apple Developer → Certificates, IDs & Profiles → **Identifiers** → your App ID (`app.tafseer.mobile`, or `APP_BUNDLE_ID`) → enable **Sign in with Apple**. EAS picks the capability up from `ios.usesAppleSignIn: true` on the next build (`eas build` syncs capabilities).
2. Supabase → Auth → Providers → **Apple** → enable, and under **Client IDs** add the bundle id (`app.tafseer.mobile`). That is all the native flow needs.
3. Optional (web / revocation): create a **Services ID** (e.g. `app.tafseer.web`) with Sign in with Apple, return URL `https://<ref>.supabase.co/auth/v1/callback`, and a **Key** with Sign in with Apple (Key ID + `.p8`). In Supabase → Apple, add the Services ID to Client IDs and generate the secret JWT from Team ID + Key ID + `.p8` (Supabase has a generator; the secret expires every 6 months).
4. **Token revocation on account deletion (required by Apple):** with the same Key (Sign in with Apple enabled), set Supabase secrets `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (full `.p8` contents) and `APPLE_CLIENT_ID` (the bundle id). After each Apple sign-in the app sends Apple's one-time code to `account` (`apple_link`), which stores a refresh token in `apple_tokens` (server-only); `delete_account` revokes it at `appleid.apple.com/auth/revoke`. Without these secrets the app still works, but deletion can't revoke the Apple token.
4. Email relay: if users hide their email, Apple forwards mail from registered domains only. Apple Developer → Services → **Sign in with Apple for Email Communication**: register the sender domain/address used for Supabase auth emails.

Admins can hide the button with Settings → Features → Sign in with Apple (the App Store requires it to stay on while Google sign-in is on).

---

## 7. Phone sign-in over WhatsApp/SMS: Twilio (Feature: `feature_phone_signin`)

| Value | Where to get it | Where to set it |
|---|---|---|
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` (**secret**) | Twilio Console | Supabase → Auth → Providers → Phone → Twilio (or env for `supabase/config.toml` locally) |
| `TWILIO_MESSAGE_SERVICE_SID` | Twilio → Messaging Services (with an approved **WhatsApp sender**) | Same place |

---

## 8. WhatsApp complaints: Meta WhatsApp Cloud API (Feature: `feature_complaints`)

| Value | Where to get it | Where to set it |
|---|---|---|
| `WHATSAPP_TOKEN` (**secret**) | Meta for Developers → WhatsApp → API setup (use a permanent System User token) | Function secret |
| `WHATSAPP_PHONE_NUMBER_ID` | Same page | Function secret |
| `WHATSAPP_VERIFY_TOKEN` | Any random string you choose | Function secret **and** Meta webhook config |
| `WHATSAPP_APP_SECRET` (**secret**) | Meta app → Settings → Basic → App secret (used to verify webhook signatures) | Function secret |
| `WHATSAPP_TEMPLATE` (optional) | Approved template name, default `complaint_update` | Function secret |
| `WHATSAPP_TEMPLATE_LANG` (optional) | default `ar` | Function secret |

Set the webhook URL to `https://<ref>.supabase.co/functions/v1/whatsapp` and subscribe to `messages`. The template's body needs `{{1}}` (complaint number) and `{{2}}` (message).

---

## 8b. AI dream summary: Anthropic API (Feature: `feature_ai_summary`, off by default)

| Value | Where to get it | Where to set it |
|---|---|---|
| `ANTHROPIC_API_KEY` (**secret**) | console.anthropic.com → API keys (set a monthly spend limit there) | Function secret (used only by `ai-summary`) |

Deploy with `supabase functions deploy ai-summary --no-verify-jwt` (it accepts only the service-role key, sent by the `orders_ai_summary` SQL trigger through Vault), then turn on **Settings → Features → AI dream summary**. Only orders whose dreamer turned on the opt-in switch are sent; the dream text is never logged. Without the key the function returns 503 and no summary is shown.

---

## 9. App build & branding (EAS / Vercel)

| Variable | Purpose | Default |
|---|---|---|
| `EXPO_PUBLIC_APP_NAME` | Display name | `Tafseer` |
| `APP_BUNDLE_ID` | iOS bundle id / Android package | `app.tafseer.mobile` |
| `EAS_PROJECT_ID` | EAS project | none |

**Vercel (web):** set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` and optionally `EXPO_PUBLIC_APP_NAME`. These are baked in at build time, so rebuild after changing them.
**Stores:** you need an Apple Developer account (Team ID, APNs key, Merchant ID) and a Google Play Console account. EAS manages signing credentials (`eas credentials`).

---

## One-shot command (backend secrets)
```bash
supabase secrets set \
  STRIPE_SECRET_KEY=sk_... STRIPE_WEBHOOK_SECRET=whsec_... APP_LINK_BASE=tafseer:// \
  LIVEKIT_URL=wss://<x>.livekit.cloud LIVEKIT_API_KEY=... LIVEKIT_API_SECRET=... \
  PASSKEY_RP_ID=tafseer.app PASSKEY_RP_NAME=Tafseer PASSKEY_ORIGINS="https://tafseer.app" \
  EXPO_ACCESS_TOKEN=... VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:... \
  WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... WHATSAPP_VERIFY_TOKEN=... WHATSAPP_APP_SECRET=... \
  ANTHROPIC_API_KEY=... \
  MOYASAR_SECRET_KEY=sk_... MOYASAR_WEBHOOK_SECRET=...
```

## Checklist
- [ ] Supabase project, `pg_cron` + `pg_net`, `supabase db push`, Vault `project_url` + `service_role_key`
- [ ] Email OTP template, redirect URLs, first admin
- [ ] App `.env` / EAS / Vercel: Supabase URL + anon key, EAS project id
- [ ] Push credentials (APNs, FCM) via `eas credentials`; VAPID keys for web push (optional)
- [ ] Stripe keys + webhook + Apple Merchant ID (or turn off paid requests and use bank transfer)
- [ ] Moyasar secret key + webhook (optional; only if you turn on `feature_mada`)
- [ ] LiveKit (or turn off `feature_voice_calls`)
- [ ] Passkey domain files (or turn off `feature_passkeys`)
- [ ] Google OAuth (or turn off `feature_google_signin`)
- [ ] Sign in with Apple capability + Supabase Apple provider with the bundle id (required on iOS while Google sign-in is on)
- [ ] Public support contacts for `/help` and `/delete-account`: `EXPO_PUBLIC_SUPPORT_WHATSAPP` (digits, e.g. `9665XXXXXXXX`) and/or `EXPO_PUBLIC_SUPPORT_EMAIL` (app `.env` / EAS / Vercel). Stores require a working contact on the support URL.
- [ ] Twilio WhatsApp sender (or turn off `feature_phone_signin`)
- [ ] Meta WhatsApp Cloud API (optional; complaints still work in-app)
- [ ] Anthropic API key (optional; only if you turn on `feature_ai_summary`)

## Key rotation
- Rotate a function secret with `supabase secrets set NAME=new`. Functions pick it up on the next invocation.
- If you rotate the service-role key, update the Vault secret too: `select vault.update_secret((select id from vault.secrets where name='service_role_key'), '<new>');`
- Rotating the Stripe webhook secret: add the new endpoint secret, deploy, then roll the old one in Stripe.

### Call recording (Feature: `feature_call_recording`, on by default)

Calls are recorded by LiveKit Egress (LiveKit Cloud includes it) and uploaded to the private Supabase Storage bucket `call-recordings` (created by migration 034).

| What | Where to get it | Where to set it |
|---|---|---|
| S3 endpoint, e.g. `https://<ref>.supabase.co/storage/v1/s3` | Supabase → Project Settings → Storage → S3 connection | `supabase secrets set RECORDING_S3_ENDPOINT=...` |
| Region (shown on the same page) | same | `RECORDING_S3_REGION=...` |
| S3 access key ID + secret (**secret**) | Supabase → Storage → S3 access keys → New access key | `RECORDING_S3_ACCESS_KEY=... RECORDING_S3_SECRET=...` |

The existing `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` start the egress. Without the `RECORDING_S3_*` secrets, calls still work but are not recorded (the consent notice is still shown while the switch is on — turn the switch off if you don't record). Retention: Admin → Settings → `audio_retention_days` (default 90).

