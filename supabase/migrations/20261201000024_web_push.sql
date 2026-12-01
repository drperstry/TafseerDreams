-- Web push (VAPID) for the web build.
-- One row per browser push subscription. The push Edge Function (_shared/push.ts)
-- sends to these next to the Expo tokens and deletes rows the push service
-- reports as gone (404/410). The app removes its own row on sign-out.

create table if not exists public.web_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists web_push_subscriptions_user_idx on public.web_push_subscriptions (user_id);

alter table public.web_push_subscriptions enable row level security;
drop policy if exists web_push_subscriptions_self on public.web_push_subscriptions;
create policy web_push_subscriptions_self on public.web_push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A browser's endpoint moves to whoever signs in on it (like claim_push_token):
-- a plain upsert fails under RLS while the row still belongs to the previous user.
-- Only https endpoints are accepted (the sender fetches them with the service role).
create or replace function public.claim_web_push(endpoint text, p256dh text, auth text) returns void
language sql security definer set search_path = public as $$
  insert into public.web_push_subscriptions (endpoint, user_id, p256dh, auth, created_at, updated_at)
  select claim_web_push.endpoint, auth.uid(), claim_web_push.p256dh, claim_web_push.auth, now(), now()
   where auth.uid() is not null
     and claim_web_push.endpoint ~ '^https://[^\s/]+/' and length(claim_web_push.endpoint) <= 1000
     and claim_web_push.p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'
     and claim_web_push.auth ~ '^[A-Za-z0-9_-]{16,30}=*$'
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
$$;
revoke execute on function public.claim_web_push(text, text, text) from public, anon;
grant execute on function public.claim_web_push(text, text, text) to authenticated;
