# Operating-cost design

Target: run the first ~10k monthly users for roughly **$25–60/month** in fixed costs. Most other costs scale with paid usage.

| Area | Choice | Why it's cheap |
|---|---|---|
| Backend | Supabase (one Postgres for DB + auth + storage + realtime) | Free tier to start, then Pro at $25/mo. No servers to run |
| Business logic | Postgres triggers, RPCs and RLS do most of the work | No function invocation per action. Counters, ratings, masking, notifications and order state all live in SQL |
| Background jobs | `pg_cron` every 15 min runs **pure SQL** | The Edge Function `maintenance` is only called when refunds are pending, plus once a day for audio cleanup |
| Push | Expo Push Service | Free. Batched (100/request). Dead tokens are pruned automatically. Offer fan-out does 1 insert per 1000 followers |
| Chat | Supabase Realtime on **one** conversation at a time (only the screen that's open) | Lowest possible realtime message count. The inbox uses a single RPC instead |
| Voice notes | AAC mono 22kHz @ 32kbps, 3-minute cap | About 240KB per minute. Deleted automatically after `audio_retention_days` (default 90) once the conversation is closed |
| Voice calls | LiveKit, audio-only, `adaptiveStream`/`dynacast` off | Only for **paid** `voice_call` services. The token TTL is capped at the purchased minutes, and the client ends the call at the limit. LiveKit can be self-hosted later on a ~$10 VPS |
| Payments | Stripe Connect destination charges | No manual payouts or accounting work. Commission comes from `application_fee_amount`. Stripe fees are per transaction only |
| Builds | EAS free tier + OTA updates (`expo-updates`) | Fixes ship without a store build |
| Admin panel | Inside the mobile app | No separate web app to host |
| Edge functions | 7 functions, cold-start friendly, `npm:` imports | Billed per invocation. Most user actions never call one |

## Levers if costs grow
1. Self-host LiveKit (or switch calls to Agora's free 10k minutes) once call volume is high.
2. Lower `audio_retention_days`.
3. Move audio to Cloudflare R2 (no egress fees) behind a signed-URL function.
4. Lower `max_offers_per_day` to reduce push volume.
