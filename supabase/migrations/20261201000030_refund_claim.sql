-- Refunds claim the order before money moves (supabase/functions/_shared/refunds.ts):
-- refund_started_at is set with a conditional update, so two concurrent refunds
-- (admin + maintenance cron, double click) can't both pay out — Moyasar partial
-- refunds have no idempotency key. A failed provider call clears it again; a
-- claim older than 15 minutes is considered abandoned and can be retaken.
alter table public.orders add column if not exists refund_started_at timestamptz;
