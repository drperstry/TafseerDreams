-- profiles uses column-level SELECT grants (migration 020: stripe_account_id and
-- commission_override stay private). Columns added after 020 must be granted
-- explicitly, or clients can't read them.
grant select (allow_public_feed) on public.profiles to anon, authenticated;
