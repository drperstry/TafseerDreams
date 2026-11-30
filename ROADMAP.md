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
- [x] CI: GitHub Action running unit tests + typecheck + deno check + SQL tests
- [x] Mofaser reply to reviews UI
- [x] Unread badge on Chats tab + notifications bell count
- [ ] Follow-up limit per order (`services.max_followups`) enforced in SQL
- [ ] Interpreter matching: suggest best mofaser by specialty + rating + response time (like "تفسير رؤياي")
- [ ] Compute `avg_response_minutes` from `orders.first_response_at` (nightly SQL)
- [ ] Scheduled call slots (booking calendar) for voice_call services
- [ ] Incoming-call UX: CallKit / ConnectionService via VoIP push
- [ ] End-to-end encryption for text messages (libsodium box, per-device keys + key backup)
- [ ] Question bundles / subscriptions (prepaid N interpretations)
- [ ] Optional AI pre-summary of the dream for the interpreter (cheap model, opt-in)
- [ ] Mada / Moyasar payment adapter for KSA
- [ ] Admin web dashboard (read-only analytics) if needed
- [ ] Accessibility pass (labels, dynamic type)
- [ ] Send server-side push/notification texts in the user's language (`profiles.locale`; currently Arabic only)
- [ ] Store assets: icon, splash, screenshots, privacy policy page

## Changelog
- 2026-11-30 — v0.1 initial platform.
- 2026-11-30 — Complete Arabic support: Arabic font, RTL on first launch, saved language, all strings translated in both languages, i18n completeness tests.
- 2026-11-30 — Removed avatar upload by owner's request: no image/file uploads. Avatars bucket write policies dropped; avatars show initials.
- 2026-11-30 — Removed voice notes (no file uploads): chat is text-only, live voice calls kept. Audio upload policy dropped; voice-note services/messages blocked in SQL.
- 2026-11-30 — Mofaser reply to reviews: "My reviews" screen in Manage tab; SQL guard lets mofasers change only the reply (adds `replied_at`).
- 2026-11-30 — Unread badges: `my_unread_counts()` SQL RPC (one call, no polling) drives the Chats tab badge and a header notifications bell with count; SQL flow test 7d.
