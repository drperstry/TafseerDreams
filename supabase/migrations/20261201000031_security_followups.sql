-- Security follow-ups from the 2026-12-01 payments/security review.

-- 1. Blocking ends following in both directions, so a blocked interpreter's
--    offers (fanned out to followers) no longer reach the person who blocked them.
create or replace function public.user_blocks_unfollow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.follows
   where (follower_id = new.blocker_id and mofaser_id = new.blocked_id)
      or (follower_id = new.blocked_id and mofaser_id = new.blocker_id);
  return null;
end $$;
revoke execute on function public.user_blocks_unfollow() from public, anon, authenticated;
drop trigger if exists user_blocks_unfollow on public.user_blocks;
create trigger user_blocks_unfollow after insert on public.user_blocks
  for each row execute function public.user_blocks_unfollow();

-- 2. Web push subscriptions only for real browser push services, so the push
--    function never POSTs to an attacker-chosen host.
create or replace function public.web_push_host_allowed(endpoint text) returns boolean
language sql immutable set search_path = public as $$
  select endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/';
$$;

create or replace function public.claim_web_push(endpoint text, p256dh text, auth text) returns void
language sql security definer set search_path = public as $$
  insert into public.web_push_subscriptions (endpoint, user_id, p256dh, auth, created_at, updated_at)
  select claim_web_push.endpoint, auth.uid(), claim_web_push.p256dh, claim_web_push.auth, now(), now()
   where auth.uid() is not null
     and public.web_push_host_allowed(claim_web_push.endpoint) and length(claim_web_push.endpoint) <= 1000
     and claim_web_push.p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'
     and claim_web_push.auth ~ '^[A-Za-z0-9_-]{16,30}=*$'
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
$$;
revoke execute on function public.claim_web_push(text, text, text) from public, anon;
grant execute on function public.claim_web_push(text, text, text) to authenticated;
-- Existing rows pointing elsewhere are dropped.
delete from public.web_push_subscriptions where not public.web_push_host_allowed(endpoint);

-- 3. When the user accepted the Terms is not public information.
revoke select (terms_accepted_at) on public.profiles from anon;
