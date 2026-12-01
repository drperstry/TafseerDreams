-- Sign in with Apple: Apple requires apps to revoke the user's Apple tokens when
-- they delete their account. The app sends Apple's one-time authorization code to
-- the `account` function, which exchanges it for a refresh token stored here;
-- account deletion revokes it with Apple. Service role only (no client policies).
create table if not exists public.apple_tokens (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);
alter table public.apple_tokens enable row level security;
revoke all on public.apple_tokens from anon, authenticated;
