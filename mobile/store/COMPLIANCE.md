# Store compliance checklist

How the native app meets the **App Store Review Guidelines** and **Google Play policies**, with the
file that proves each point, the answers for Apple's **App Privacy** ("nutrition label") and Google
Play's **Data safety** form (derived from what the code actually stores), and the **App Review notes**.

Keep this in step with `src/lib/legal.ts` (privacy policy / terms), `docs/TECHNICAL.md` and the migrations.
Last reviewed: 2026-12-01 (migration 27).

---

## 1. Apple App Store Review Guidelines

| Guideline | How the app meets it | Evidence |
|---|---|---|
| **1.2 User-generated content** (chat, reviews, stories, public feed) | Terms say zero tolerance for objectionable content and that reports are reviewed within 24 hours. Report any message (long-press, or the VoiceOver action) or the other user (chat header ⋯ → Report user). Block any user (⋯ → Block user). A block stops messages and calls in both directions and stops new orders between the two (enforced in SQL). Blocked users are listed in Profile → Blocked users, with unblock. Every report and block notifies all admins at once; admins suspend users from Admin → Users → Reports. Contact details are masked in consultation messages. Stories and public-feed posts are published only after admin review. | `supabase/migrations/20261201000027_store_compliance.sql` (`user_blocks`, `block_user`, `before_message_insert`, `orders_block`, `reports_notify`), `src/app/chat/[id].tsx` (`openMenu`, `report`), `src/app/blocked.tsx`, `src/lib/legal.ts` (Terms → Conduct), `supabase/functions/calls/index.ts`, SQL flow test 33 |
| **1.4 / 1.1 Safety** | The interpretation is labelled as opinion, not medical, psychological, religious, legal or financial advice (Terms plus a disclaimer on the order form and in Profile). | `src/lib/legal.ts`, `disclaimer` in `src/lib/i18n.ts` |
| **2.1 App completeness** | No placeholder, lorem ipsum, "beta" or "test" text in the UI. Sign-in, verify and home screens handle a network failure with a message instead of crashing. Before review: publish some dream symbols (the empty dictionary says "being prepared") and approve at least one interpreter with services. | `src/app/(auth)/index.tsx` (`attempt`), `src/app/(auth)/verify.tsx`, `src/app/(tabs)/index.tsx`, `src/lib/auth.tsx` |
| **2.3.7 / 2.3.8 Accurate metadata** | The home-screen name is «رموز الرؤى» in both languages (the same as the store name). | `locales/ar.json`, `locales/en.json` |
| **2.5.4 Background modes** | Only `audio` (keeps a live call running) and `remote-notification`. `voip` was removed because there is no PushKit/CallKit. | `app.config.ts` → `ios.infoPlist.UIBackgroundModes` |
| **3.1.1 / 3.1.3(d) Payments** | Everything sold is a **person-to-person service from a human interpreter**: a written interpretation of one dream (with follow-up chat), or a live one-to-one voice call. Bundles are prepaid interpretations from the same interpreter. Speed tiers are a faster reply from that human. The AI summary is free, opt-in, and only helps the interpreter. Nothing digital is unlocked without a human, so the app uses Stripe (card / Apple Pay / Google Pay), Moyasar (mada) or a bank transfer instead of In-App Purchase. See the risk note in section 5. | `supabase/functions/payments/index.ts` (header note), `supabase/migrations/20261130000018_question_bundles.sql`, `20261201000023_speed_tiers.sql`, `20261201000022_ai_summary_analytics.sql` |
| **4.2 Minimum functionality** | A marketplace with chat, live calls, refunds, complaints, a dream-symbol dictionary and stories. It is not a web wrapper. | — |
| **4.8 Login services** | Google sign-in is offered, so **Sign in with Apple** is shown on iOS. It uses the official `AppleAuthenticationButton` (black in light mode, white in dark mode), sits above Google, asks only for name and email (the email can be hidden), and saves the name to `display_name` on the first sign-in. The admin switch `feature_apple_signin` must stay on while Google is on. | `src/lib/apple.ts`, `src/components/AppleSignInButton.tsx`, `app.config.ts` (`ios.usesAppleSignIn`), `docs/KEYS_SETUP.md` §6b |
| **5.1.1(i) Privacy policy** | Public `/privacy`, linked from sign-in, Profile and the store listing. It names every processor: Supabase, Stripe, Moyasar, Twilio, Meta WhatsApp, Expo/Apple/Google push, LiveKit, Anthropic (AI summary), Google/Apple sign-in. | `src/lib/legal.ts`, `src/app/privacy.tsx` |
| **5.1.1(v) Account deletion** | Profile → Delete account deletes the account in the app (after active orders finish). The public `/delete-account` page explains what is deleted and what is kept, and how to delete on the web. For Sign in with Apple accounts, deletion also revokes the Apple tokens (`appleid.apple.com/auth/revoke`) using the refresh token kept from sign-in (`apple_tokens`, server-only; needs the `APPLE_*` secrets). | `src/app/(tabs)/profile.tsx`, `supabase/functions/account/index.ts`, `src/app/delete-account.tsx`, `supabase/functions/_shared/apple.ts` |
| **5.1.1 Purpose strings** | Microphone: live voice consultations, calls recorded with consent (ar + en). Camera: needed only because the WebRTC binary links camera APIs; the string says the camera is not used. The Face ID string was removed because SecureStore biometrics are not used. | `app.config.ts`, `locales/*.json` |
| **5.1.2(i) Data shared with third-party AI** | The AI summary is off by default (`feature_ai_summary`). The dreamer turns it on per request, with a note that the dream text goes to an external AI provider. Anthropic is named in the privacy policy. | `src/app/order/new.tsx` (`aiSummaryPrivacy`), `src/lib/legal.ts` |
| **Privacy manifest** (required since May 2024) | `NSPrivacyTracking: false`, no tracking domains. Required-reason APIs: UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1, DiskSpace E174.1. The collected data types match section 3. Expo, React Native and Stripe pods also ship their own manifests, which Xcode merges. | `app.config.ts` → `ios.privacyManifests` |
| **Export compliance** | `ITSAppUsesNonExemptEncryption = false`. The app uses only HTTPS/TLS and WebRTC DTLS-SRTP, which are exempt. | `app.config.ts` → `ios.config.usesNonExemptEncryption` |
| **Age rating** | Users must be 18+ (Terms). A one-time confirmation on first sign-in ("I am 18 or older and agree to the Terms") is stored as `profiles.terms_accepted_at`, and `payments` refuses an order until it is set. Answer the questionnaire with unrestricted user-to-user communication, so the rating is **18+**. | `src/app/accept-terms.tsx`, `src/app/(tabs)/_layout.tsx`, migration 27, `supabase/functions/payments/index.ts` |
| **Support URL** | Public `/help`: FAQ, how to contact support (in-app ticket, complaints, WhatsApp or email when configured), and links to privacy, terms and delete-account. | `src/app/help.tsx`, `EXPO_PUBLIC_SUPPORT_WHATSAPP` / `EXPO_PUBLIC_SUPPORT_EMAIL` |

## 2. Google Play policies

| Policy | How the app meets it | Evidence |
|---|---|---|
| **Target API level** | Expo SDK 58 / React Native 0.88 build with `targetSdk 36` and `compileSdk 37` (above Play's current minimum of 35), so `expo-build-properties` is not needed. | `node_modules/react-native/gradle/libs.versions.toml` |
| **Permissions (minimum needed)** | Declared: `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `POST_NOTIFICATIONS`. Library defaults that stay: `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `VIBRATE`, `BLUETOOTH`, `BLUETOOTH_ADMIN` (headsets), `RECEIVE_BOOT_COMPLETED` (notifications). **Blocked**: `CAMERA` (calls are `video={false}`), `SYSTEM_ALERT_WINDOW`, `READ/WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_*`, location, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PROJECTION`. | `app.config.ts` → `android.permissions`, `android.blockedPermissions` |
| **Foreground services** | None, so no foreground-service declaration is needed. The WebRTC screen-share service is removed from the manifest, and the expo-audio background playback service is turned off. | `app.config.ts` (`withoutScreenShareService`, `expo-audio` options) |
| **User data / backups** | `android:allowBackup="false"`: auth tokens are kept out of cloud backups and device transfers. | `app.config.ts` → `android.allowBackup` |
| **UGC policy** | Same as Apple 1.2: Terms, in-app reporting, blocking, admin moderation within 24 hours. | see 1.2 |
| **Account deletion** | Deletion in the app plus the web URL `https://<web-domain>/delete-account` (enter it in Play Console → Data safety → Data deletion). | `src/app/delete-account.tsx` |
| **Payments policy** | The app sells person-to-person services, which are not digital goods, so Google Play Billing is not required. Payment goes through Stripe, Google Pay, Moyasar or bank transfer. | see 3.1.1 |
| **Versioning** | `version` 1.0.0, `runtimeVersion` policy `appVersion`. `android.versionCode` and `ios.buildNumber` are auto-incremented by EAS (`appVersionSource: remote`, production `autoIncrement`). | `app.config.ts`, `eas.json` |

---

## 3. Apple App Privacy answers (App Store Connect → App Privacy)

**Do you or your third-party partners collect data from this app?** Yes.
**Tracking:** No data is used for tracking. There is no ATT prompt, no ads SDK and no data broker.

| Data type | Collected | Linked to user | Tracking | Purpose | What it is |
|---|---|---|---|---|---|
| Contact Info → **Name** | Yes | Yes | No | App Functionality | display name (Apple / profile) |
| Contact Info → **Email Address** | Yes | Yes | No | App Functionality | email sign-in, Google or Apple account |
| Contact Info → **Phone Number** | Yes | Yes | No | App Functionality | phone sign-in, WhatsApp complaints |
| User Content → **Emails or Text Messages** | Yes | Yes | No | App Functionality | chat with the interpreter or support |
| User Content → **Customer Support** | Yes | Yes | No | App Functionality | support tickets, complaints |
| User Content → **Other User Content** | Yes | Yes | No | App Functionality | dream text and optional details, reviews, stories, public-feed posts, reports |
| Financial Info → **Payment Info** | Yes (Stripe payment sheet) | Yes | No | App Functionality | card details go to Stripe or Moyasar, never to our servers |
| Financial Info → **Other Financial Info** | Yes | Yes | No | App Functionality | bank-transfer sender name and reference |
| Purchases → **Purchase History** | Yes | Yes | No | App Functionality | orders, bundles, refunds |
| Identifiers → **User ID** | Yes | Yes | No | App Functionality | account id |
| Identifiers → **Device ID** | Yes | Yes | No | App Functionality | push notification token |
| Usage Data → **Product Interaction** | Yes | Yes | No | App Functionality | interpreter profile views (once per visitor per day) and response times |
| User Content → **Audio Data** | Yes | Yes | No | App Functionality, Customer Support | live calls are recorded (with both participants' consent before each call) and kept for the participants and admins until `audio_retention_days` |
| Location, Contacts, Health, Browsing, Search history, Sensitive info, Diagnostics, Photos/Videos | No | — | — | — | — |

## 4. Google Play Data safety answers

- **Does the app collect or share any of the required user data types?** Yes.
- **Is all user data encrypted in transit?** Yes (HTTPS/TLS; calls use DTLS-SRTP).
- **Do you provide a way for users to request that their data is deleted?** Yes: in the app, and at `https://<web-domain>/delete-account`.
- **Shared with third parties:** **None.** Every provider (Supabase, Stripe, Moyasar, Twilio, Meta WhatsApp, Expo/FCM, LiveKit, Anthropic) processes data on our behalf as a service provider, which Play does not count as sharing. Data the user chooses to send to their interpreter is a user-initiated transfer.

| Category → type | Collected | Optional? | Ephemeral? | Purposes |
|---|---|---|---|---|
| Personal info → Name | Yes | Required | No | App functionality, Account management |
| Personal info → Email address | Yes | Optional (phone or Google/Apple possible) | No | App functionality, Account management |
| Personal info → Phone number | Yes | Optional | No | App functionality, Account management |
| Personal info → User IDs | Yes | Required | No | App functionality, Account management |
| Financial info → Purchase history | Yes | Required for orders | No | App functionality |
| Financial info → Payment info | Yes (Stripe, Google Pay) | Optional (bank transfer possible) | No | App functionality, Fraud prevention |
| Financial info → Other financial info | Yes (bank-transfer name/reference) | Optional | No | App functionality |
| Messages → Other in-app messages | Yes | Required for consultations | No | App functionality |
| Audio → Voice or sound recordings | Yes (live call recordings) | Optional (only if the user makes a call) | No (recordings are stored) | App functionality, Fraud prevention / dispute handling |
| App activity → Other user-generated content | Yes | Required for orders | No | App functionality |
| App activity → App interactions | Yes (profile views) | Required | No | Analytics (shown to interpreters) |
| Device or other IDs | Yes (push token) | Optional | No | App functionality (notifications) |
| Location, Contacts, Photos/Videos, Files, Calendar, Health, Web browsing, App info & performance | No | — | — | — |

Play Console also asks:
- **Content rating:** users can interact or exchange content (yes); digital purchases (yes: person-to-person services); no violence, gambling or sexual content. Target audience: **18+ only**.
- **Ads:** No.
- **Financial features, Health, Government, News:** No.
- **App access:** give reviewers a test login (see the review notes below).

---

## 5. App Review notes (paste into App Store Connect → App Review Information → Notes)

```
WHAT THE APP IS
رموز الرؤى is a marketplace where people send a dream to an independent, human dream interpreter
and receive that person's interpretation in a private text chat, or book a live one-to-one voice
call with them. Interpreters apply and are reviewed by our admins.

PAYMENTS (Guideline 3.1.3(d) person-to-person services)
Every paid item is a personal service performed by a human interpreter for one specific user:
- a written interpretation of the user's dream by the chosen interpreter (with follow-up questions in chat),
- a live one-to-one voice consultation (minutes with that interpreter),
- a "bundle" = several prepaid interpretations by the SAME interpreter,
- a faster reply time from that interpreter (speed tier).
No digital content, feature, subscription or currency is unlocked without a human providing the service.
The optional AI summary is free (it only helps the interpreter read the dream). The interpreter
receives the payment minus a platform commission, as with other real-time consultation marketplaces.
Payment is by card / Apple Pay (Stripe), mada (Moyasar) or bank transfer. Late replies are refunded automatically.

SIGN-IN
Test dreamer: phone <+1 555 555 0100>, code <123456>   (Supabase test OTP)
Test interpreter: phone <+1 555 555 0101>, code <123456>
Sign in with Apple and Google are also available.

SAFETY (Guideline 1.2)
- Terms of use: zero tolerance for objectionable content; reports are reviewed within 24 hours.
- Report: long-press any message, or tap ⋯ in the chat header → Report user.
- Block: ⋯ in the chat header → Block user (no messages, calls or new orders between the two;
  unblock in Profile → Blocked users). Every report or block alerts our admins immediately.
- Contact details in messages are masked automatically; stories and public posts are reviewed before publishing.

OTHER
- Microphone is used only during live voice calls. Calls are recorded only after each participant accepts an in-app notice ("This call is recorded") before the call; recordings are private (participants + admins) and deleted after the retention period. The camera is never used.
- No image, file or voice-note uploads anywhere in the app.
- Account deletion: Profile → Delete account (also explained at https://<web-domain>/delete-account).
- Support: https://<web-domain>/help
```

Before submitting, replace the `<…>` placeholders, create the two test users, approve the test
interpreter with at least one service, and keep `feature_apple_signin` on.

---

## 6. Owner to-do (outside the code)

- [ ] Apple Developer: enable **Sign in with Apple** on the App ID, set up Supabase's Apple provider with the bundle id (`docs/KEYS_SETUP.md` §6b), and register the auth email domain for Apple's private relay.
- [ ] Supabase Auth → Phone → **test phone numbers + fixed OTPs** for the reviewers (Apple and Google).
- [ ] Set `EXPO_PUBLIC_SUPPORT_WHATSAPP` and/or `EXPO_PUBLIC_SUPPORT_EMAIL` (EAS and Vercel), so `/help` shows a contact that works without an account.
- [ ] App Store Connect: App Privacy (section 3), age rating questionnaire (18+), export compliance (no, already in the Info.plist), support URL `/help`, privacy URL `/privacy`, review notes (section 5).
- [ ] Play Console: Data safety (section 4), account deletion URL `/delete-account`, content rating, target audience 18+, app access (test login), ads = no.
- [ ] Seed content before review: published dream symbols, at least one approved interpreter with services and a profile.
- [ ] Deploy migration 27 and the `payments` and `calls` functions **together with** the app build that has the 18+ screen (older builds can't set `terms_accepted_at`, so their orders would be refused).
