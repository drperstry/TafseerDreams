# Roadmap & progress tracker

The scheduled improvement routine (every 3 hours) picks the **top unchecked item**, implements it with tests, ticks it here, and appends a changelog line. Keep the items small.

## ✅ Done — v0.1 (2026-11-30)
- [x] Supabase schema with RLS for users / mofasers / admins
- [x] Email OTP sign-in + passkeys (WebAuthn) via Edge Function
- [x] Mofaser application → admin approval; only admins change roles
- [x] Per-mofaser services & pricing (text, voice note, live call, express SLA)
- [x] Apple Pay / Google Pay via Stripe; admin-configurable commission (global + per-mofaser override); Stripe Connect payouts
- [x] Secure chat: text + voice notes (private bucket, signed URLs), contact-info masking, reports
- [x] LiveKit voice calls limited to purchased minutes
- [x] Follow interpreters; offers pushed to followers (rate-limited)
- [x] Admin broadcast push (mofasers / users / all / single)
- [x] Admin ↔ mofaser private channel; support tickets + FAQ
- [x] Auto refund when SLA missed; auto-complete after 72h; reviews & ratings
- [x] Arabic (RTL) + English; dark mode
- [x] Full Arabic localisation: Arabic default, IBM Plex Sans Arabic font, RTL applied on first launch, saved language choice, all strings in both languages (enforced by tests)
- [x] Unit tests, SQL flow tests, Deno type-check

## 🔜 Next (top = highest priority)
- [x] Interpreter profile: about, years of experience, contact hours, achievements (dreams came true, views, favorites); specialties removed
- [x] Google sign-in (Supabase OAuth, admin switch `feature_google_signin`)
- [x] Phone sign-in (Saudi + international) with the code sent over WhatsApp (SMS fallback)
- [x] Payments: Apple Pay, card (Stripe Payment Sheet), bank transfer (admin confirms)
- [x] Complaint management connected to WhatsApp (Cloud API webhook + replies)
- [x] «رؤى تحققت» public page: anonymous fulfilled-dream stories, admin review, reads + favorites
- [x] CI: GitHub Action running unit tests + typecheck + deno check + SQL tests
- [x] Mofaser reply to reviews UI
- [x] Unread badge on Chats tab + notifications bell count
- [x] Admin feature switches (Settings → Features), enforced in SQL
- [x] Web build + Vercel deployment (`vercel.json`)
- [x] Follow-up limit per order (`services.max_followups`) enforced in SQL
- [x] Interpreter matching: suggest best mofaser by specialty + rating + response time (like "تفسير رؤياي")
- [x] Compute `avg_response_minutes` from `orders.first_response_at` (nightly SQL)
- [x] Scheduled call slots (booking calendar) for voice_call services
- [x] ~~Incoming-call UX: CallKit / ConnectionService via VoIP push~~ — closed (blocked, not built): needs an Apple VoIP push certificate, direct APNs (Expo push can't send PushKit pushes) and a native dev-client build to test. Current behaviour stays: a high-priority «📞 مكالمة واردة» push (max 1/min) opens the call screen.
- [x] ~~End-to-end encryption for text messages (libsodium box, per-device keys + key backup)~~ — closed (won't do): the server must read messages to mask phone numbers/emails (prevents taking payment off-platform), to build the public feed snapshot and to review abuse reports and complaints. Chats are encrypted in transit (TLS) and at rest (Supabase), and only members can read them (RLS).
- [x] Question bundles / subscriptions (prepaid N interpretations)
- [x] Optional AI pre-summary of the dream for the interpreter (cheap model, opt-in)
- [ ] Mada / Moyasar payment adapter for KSA
- [x] Complaint SLA: auto-escalate complaints with no admin reply in 24h; complaint stats in admin dashboard
- [x] Admin web dashboard (read-only analytics) if needed
- [x] Accessibility pass (labels, dynamic type)
- [x] Send server-side push/notification texts in the user's language (`profiles.locale`; currently Arabic only)
- [x] Web payments: Stripe Payment Element for paid requests on the web build (currently mobile-only)
- [x] Web push notifications (VAPID) for the web build
- [x] Daily free interpretation quota per interpreter (resets at midnight Makkah time), like "رؤياي"
- [x] Store assets: icon, splash, screenshots, privacy policy page
- [x] Opt-in public feed of anonymized interpreted dreams (free browsing; drives discovery)
- [x] Speed tiers per service (6h / 24h / 48h) with the full price shown up front; auto-refund/reassign if unanswered
- [x] Dream-symbols dictionary (رموز الأحلام): searchable A–Z symbol glossary, admin-curated, free (common in Arabic tafsir apps; fits the «رموز الرؤى» brand)
- [x] Follow-ups from the 2026-12-01 release audit: enforce call length server-side (LiveKit room max duration), offer daily limit + broadcasts fan-out in SQL, move `activateOrder` into one SQL transaction, column-level privacy for `profiles` (`stripe_account_id`, `commission_override`), rate-limit complaint replies/support tickets, collapse chat pushes (one Edge call per message per recipient)

## Changelog
- 2026-11-30 — v0.1 initial platform.
- 2026-11-30 — Complete Arabic support: Arabic font, RTL on first launch, saved language, all strings translated in both languages, i18n completeness tests.
- 2026-11-30 — Removed avatar upload by owner's request: no image/file uploads. Avatars bucket write policies dropped; avatars show initials.
- 2026-11-30 — Removed voice notes (no file uploads): chat is text-only, live voice calls kept. Audio upload policy dropped; voice-note services/messages blocked in SQL.
- 2026-11-30 — Mofaser reply to reviews: "My reviews" screen in Manage tab; SQL guard lets mofasers change only the reply (adds `replied_at`).
- 2026-11-30 — Unread badges: `my_unread_counts()` SQL RPC (one call, no polling) drives the Chats tab badge and a header notifications bell with count; SQL flow test 7d.
- 2026-11-30 — Admin feature switches: 10 `feature_*` columns on `app_settings`, toggled in Admin → Settings, enforced by SQL triggers (also for Edge Functions) and hidden in the app; SQL flow test 11.
- 2026-11-30 — Web + Vercel: `vercel.json`, `npm run build:web`, web versions of payments (mobile-only notice), calls (livekit-client), passkeys (WebAuthn), push (no-op), Alert, and RTL; CI builds the web export.
- 2026-11-30 — Follow-up limit: `orders.followups_used` + SQL trigger caps dreamer messages after "answered" at `services.max_followups`; chat shows follow-ups left; SQL flow test 9a.
- 2026-11-30 — Interpreter profile details: years of experience, contact hours, achievements card (dreams came true via "تحققت رؤياي", profile views deduped per viewer/day, favorites, interpretations); specialties removed from the UI; Google sign-in with an admin switch; SQL flow test 12.
- 2026-11-30 — Phone sign-in with a WhatsApp code (Saudi `05…` or any `+code`), payment method picker (Apple Pay / card / bank transfer with admin confirm, 72h expiry), complaints in-app + WhatsApp (`whatsapp` Edge Function, ticket numbers, status updates sent to WhatsApp); fixed sign-up for phone-only accounts; SQL flow tests 13–14, phone unit tests.
- 2026-11-30 — Redesign: softer modern look (blush/plum palette, aubergine dark mode, Readex Pro font, pill buttons, shadowed cards, gradient hero on home/sign-in/profile, Ionicons tab bar and stats, pastel initials that skip titles like «الشيخ»). Fixed clipped tab labels on web.
- 2026-11-30 — Brand theme from the «رموز الرؤى» logo (teal #237F9C / steel blue #5B87A1, navy-teal dark mode), logo on sign-in, gender-neutral greeting; Settings → Text size (small / normal / large / extra large) saved on the device and applied across the app.
- 2026-11-30 — «رؤى تحققت»: dreamers share how their dream came true (anonymous, contact info masked, admin review), public tab with latest / most read / most favorited / my favorites, story page with favorite + share + interpreter link, latest stories on interpreter profiles, home banner; reads counted once per reader; dreamer id not readable by clients; SQL flow test 15.
- 2026-11-30 — Interpreter matching: `suggest_mofasers()` SQL RPC ranks available interpreters by Bayesian rating, 90-day response time and experience; «مقترحون لك» card on Discover with "replies in …" badge; SQL flow test 16.
- 2026-11-30 — Response time: nightly `refresh_response_times()` pg_cron job (pure SQL) stores each interpreter's 90-day average first reply in `profiles.avg_response_minutes`; field now server-only; «يرد خلال» badge on interpreter profiles; SQL flow test 17.
- 2026-11-30 — Call booking: `call_slots` table (interpreters publish open times in Manage → Call times; booked slots private), `book_call_slot()` SQL RPC for paid voice_call orders (reschedule frees the old slot, notifies the interpreter); chat shows the call time + book/change button; SQL flow test 18.
- 2026-11-30 — Security hardening before the first main release: chat members can no longer move their membership into other conversations, follows can't be re-pointed, applications can't self-approve, `housekeeping()` is cron-only; Edge Functions validate dreamer context, offer discounts/services and the WhatsApp verify token; indexes for chat order lookup and housekeeping; SQL flow test 19.
- 2026-11-30 — Complaint SLA: hourly pg_cron `escalate_stale_complaints()` (pure SQL) flags complaints whose latest user message has no admin reply for 24h and notifies admins once; an admin reply clears it; admin complaints screen shows stats from one `complaint_stats()` RPC (open, overdue, new/closed in 30 days, avg first reply) and an "Overdue" badge; SQL flow test 20.
- 2026-11-30 — Notifications in the user's language: `notifications_localize` BEFORE INSERT trigger translates all system notification texts (SQL + Edge Functions, incl. numbered complaint texts) for `profiles.locale = 'en'`; user-written text untouched; app syncs `profiles.locale` with the app language on sign-in; SQL flow test 21.
- 2026-11-30 — Docs: `docs/TECHNICAL.md` (architecture, data model, flows, cron jobs, functions, deployment, testing, conventions) and `docs/KEYS_SETUP.md` (every key/secret with where to get and set it, checklist, rotation); README updated (no voice notes, links to docs). All branches merged into `main`.
- 2026-11-30 — Daily free quota: interpreters set `profiles.daily_free_quota` in Profile; `orders_free_quota` SQL trigger (advisory lock, also binds the service role) blocks free orders past the cap until midnight Makkah time; `free_quota_left()` RPC shows "N free left today" on the interpreter page and disables the request button when full; SQL flow test 22.
- 2026-11-30 — Question bundles: interpreters set `services.bundle_size` (2–20) on text services; the dreamer pays once and, after the first interpretation is answered, gets N-1 credits (`bundle_credits`, 1 year, RLS read-only) that SQL trigger `orders_bundle_redeem` spends with row locks (price forced to 0); refunded credit orders return the credit, a refunded bundle revokes unused credits; admin switch `feature_bundles`; request screen offers «use bundle credit»; SQL flow test 23. (Skipped E2E encryption: it conflicts with server-side contact masking and abuse reports; needs an owner decision.)
- 2026-12-01 — Accessibility pass: screen-reader labels/roles for shared Button, Card, StarPicker (per-star "N of 5"), headers (H/Hero), chat call/close/send icons (emoji → Ionicons), message long-press report as an a11y action, language and availability toggles; decorative emoji hidden; system dynamic type kept with a 1.6× cap so layouts don't break.
- 2026-12-01 — Release audit (security, money, performance, bugs). Payments: webhook only activates the order's own PaymentIntent for the full amount, late payments on cancelled orders are refunded, a failed attempt no longer cancels the order (`payment_intent.canceled` instead), cancelling cancels the intent, refunds can't be booked twice, bank-transfer refunds go to admins. SQL (migration 19): complaints only use the caller's verified WhatsApp number (no reading strangers' replies), anonymous orders hidden from the interpreter in chat list/push/profile reads, in-progress orders refunded 48h after the deadline, bundle size fixed at purchase, cancelled call orders free their slot, free quota ignores cancelled orders, avatar URLs locked, push token handover RPC, faster `suggest_mofasers` + RLS + 9 FK indexes; SQL flow test 24. Edge: passkey sign-in blocked for suspended users, passkeys removed on account deletion, voice-call switch + ring throttle, push fetch timeout, dead voice-note cleanup removed. App: push token removed on sign-out, cold-start notification taps no longer lost, profile not reloaded on token refresh, stale session in SecureStore cleared, chat paging deduped, double-submit guards, call screen backs out once, Arabic-Indic digits accepted in codes and admin/service numbers.
- 2026-12-01 — AI dream summary + admin analytics: dreamers can opt in (switch + privacy note) to an AI summary for the interpreter; `orders_ai_summary` SQL trigger wakes the new `ai-summary` Edge Function once when the order is paid (admin switch `feature_ai_summary`, off by default, needs `ANTHROPIC_API_KEY`), which stores a short structured summary (symbols, emotions, people, setting; not an interpretation) shown to the interpreter as a collapsible «ملخص آلي» card in the chat; `admin_analytics(days)` RPC (admins only, Makkah days) powers Manage → Analytics (GMV, revenue, commission, refunds, users, interpreters, first reply, complaints, daily bar chart, 7/30/90 days); SQL flow tests 28a–28b.
- 2026-12-01 — Web payments + web push: the web build pays by card with the Stripe Payment Element (`pay.web.tsx`, `confirmPayment` with `redirect: 'if_required'`, 3-D Secure, redirect return to `/orders` cancels failed attempts; webhook still activates; bank transfer unchanged). Web push over VAPID: `web_push_subscriptions` + `claim_web_push` RPC (migration 24), service worker `mobile/public/sw.js` (tag = conversation, click opens/focuses the notification route), `push.web.ts` subscribes after sign-in (on first tap, skipped without `EXPO_PUBLIC_VAPID_PUBLIC_KEY` or Push API) and removes the subscription on sign-out; `_shared/webpush.ts` (WebCrypto VAPID JWT + aes128gcm, timeouts, 404/410 cleanup) wired into `pushToUsers`; SQL flow test 30, notification-path unit test.
- 2026-12-01 — Store assets: public `/privacy` and `/terms` pages (ar/en, `src/lib/legal.ts`, linked from sign-in and Profile); icon, Android adaptive icon and splash (expo-splash-screen, light/dark theme backgrounds) regenerated from the logo; store listing text (`mobile/store/listing.{ar,en}.md`) and a Playwright screenshot script (`mobile/scripts/store-screenshots.mjs`).
- 2026-12-01 — «رموز الأحلام» + «رؤى مفسَّرة»: admin-curated dream-symbols dictionary (`dream_symbols`, Arabic-normalised search with `normalize_ar()`, `search_symbols()` RPC for anon too, A–Z letter chips, debounced paginated search, symbol page, admin create/edit/publish/delete) and an opt-in anonymous public feed of interpreted dreams (`share_to_public_feed()` snapshots the dream + the interpreter's reply with contact info masked, interpreter consent `profiles.allow_public_feed`, admin review with notifications in both languages, withdraw, dreamer id not readable); share action on answered orders (orders tab + chat), Discover cards, admin switches `feature_symbols` / `feature_public_feed`; SQL flow tests 26–27.
- 2026-12-01 — Admin refund policies + audit follow-ups (migration 20): admin-editable `sla_grace_hours` (in-progress SLA refunds) and `bundle_refund_mode` (`full` / `unused_only`: `bundle_refund_cents()` prorates bundle refunds, Stripe partial refund, prorated ledger, honest notification); `activate_order()` SQL transaction replaces the Edge writes; offer daily cap + expiry in a locked SQL trigger; `admin_broadcast()` RPC writes all inbox rows in one statement + one `dispatch_broadcast` fan-out; complaint-reply/support-ticket rate limits; chat pushes collapse per chat (10 min); `profiles.stripe_account_id`/`commission_override` hidden from clients (column grants, `my_payout_status()`, `admin_commission_overrides()`); voice-call length enforced with `call_sessions` + per-minute `end_overdue` room deletion; SQL flow test 25.
- 2026-12-01 — Closed CallKit (needs an Apple VoIP certificate + native build; incoming-call push stays) and end-to-end encryption (would break contact masking, the public feed and abuse review). Fixed: `profiles.allow_public_feed` granted to clients (migration 26) + SQL test 32 guarding every new profiles column; merged ROADMAP duplicates.
- 2026-12-01 — Speed tiers (migration 23): optional per-service answer-time prices (`service_tiers`, admin-allowed hours `app_settings.speed_tier_hours` default 6/24/48, min price, paid single text services only — no bundles/credits/free quota), dreamer picks a tier with the full price shown before paying, `payments` prices from the tier row (`resolveTierPrice`), `orders.tier_hours` drives `due_at` in `activate_order`; SLA-refunded text orders notify the dreamer to resend the same dream to another interpreter (`reassign`, prefilled order/new + interpreter picker); tier on order cards and the chat order card; admin switch `feature_speed_tiers`; SQL flow test 29.
