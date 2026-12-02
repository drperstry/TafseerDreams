# Store listing (English)

> Copy into App Store Connect and Google Play Console. Replace `<web-domain>` with the web build's domain (Vercel).

| Field | Value | Limit |
|---|---|---|
| App name | رموز الرؤى | 30 chars |
| Subtitle (App Store) | Private dream interpretation | 30 chars (28) |
| Category | Lifestyle | — |
| Age rating | 17+ on the App Store (unrestricted user-to-user chat); "Adults" in the Google Play questionnaire | — |
| Support URL | `https://<web-domain>/help` (public: FAQ, in-app support, WhatsApp/email when `EXPO_PUBLIC_SUPPORT_*` is set) | — |
| Account deletion URL (Google Play) | `https://<web-domain>/delete-account` | — |
| Privacy policy URL | `https://<web-domain>/privacy` | — |
| Terms of use URL | `https://<web-domain>/terms` | — |

## Promotional text (170 chars)

Write your dream, choose your interpreter, and get a reply within the promised time or an automatic full refund. Privacy first: requests are anonymous by default.

## Keywords (App Store, 100 chars)

```
dream,interpretation,dreams,interpreter,meaning,vision,visions,tafseer,ruya,manam,arabic,sleep
```

## Short description (Google Play, 80 chars)

Interpret your dreams with trusted interpreters, privately, with auto refunds.

## Full description

رموز الرؤى connects you with trusted dream interpreters in one safe, simple place.

**How it works**
• Browse interpreters with their ratings, response times, services and prices.
• Write your dream and, if you like, add details that help the interpretation.
• Pay securely by card, Apple Pay or Google Pay, or by bank transfer.
• Follow up in a private text chat, or book a live voice call.

**Privacy first**
• Requests are anonymous by default; your email and phone are never shared with interpreters.
• Contact details in messages are masked automatically.
• Voice calls are recorded and kept for both participants, with their consent; there are no image or file uploads.

**On-time guarantee**
If the interpreter doesn't reply within the promised time, you're refunded in full automatically.

**And more**
• "Dreams that came true": real stories shared anonymously by their dreamers.
• Follow your favourite interpreters and get their offers.
• Notifications in your language, full Arabic and English support, and dark mode.
• Contact support or file a complaint in the app or over WhatsApp.
• Are you an interpreter? Apply from your profile.

Note: an interpretation is the interpreter's personal view, not a certainty, and does not replace professional advice.

## App Review notes

Full text to paste (and the reasoning behind it): `store/COMPLIANCE.md` → "App Review notes".

- Sign-in uses a one-time code: use the Supabase test phone number(s) with a fixed code (Supabase → Auth → Providers → Phone → Test OTPs) for a test dreamer and a test interpreter, and enter them in App Store Connect. Sign in with Apple also works.
- Payments (3.1.3(d)): every paid item is a human interpreter's personal service to one dreamer (a written interpretation, or a live voice call); bundles are prepaid interpretations by the same interpreter. Nothing digital is unlocked without a person. So card / Apple Pay / mada via Stripe and Moyasar, not In-App Purchase.
- User-generated content (1.2): Terms with zero tolerance, report any message or user, block users (chat ⋯ menu), admins alerted on every report and review within 24 hours.
- Voice calls (LiveKit) need microphone permission only and are recorded after both participants accept a clear notice before each call. No image or file uploads.
- Account deletion: Profile → Delete account (also explained at `/delete-account`).
