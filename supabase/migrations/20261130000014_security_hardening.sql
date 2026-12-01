-- Security hardening (review before the first main release).

-- 1. Members may only change their own read marker / mute flag. Without this,
--    the update policy let a member move their row to any conversation and
--    read or post in someone else's chat.
create or replace function public.guard_member_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' then return new; end if;
  if new.conversation_id is distinct from old.conversation_id or new.user_id is distinct from old.user_id then
    raise exception 'not allowed to change conversation membership';
  end if;
  return new;
end $$;
create trigger conversation_members_guard before update on public.conversation_members
  for each row execute function public.guard_member_update();

-- 2. Followers may only toggle notify_offers (changing mofaser_id skewed followers_count).
create or replace function public.guard_follow_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' then return new; end if;
  if new.mofaser_id is distinct from old.mofaser_id or new.follower_id is distinct from old.follower_id then
    raise exception 'not allowed to change who you follow; unfollow instead';
  end if;
  return new;
end $$;
create trigger follows_guard before update on public.follows
  for each row execute function public.guard_follow_update();

-- 3. New applications always start pending; only review_application() decides.
create or replace function public.guard_application_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' or public.is_admin() then return new; end if;
  new.user_id := auth.uid();
  new.status := 'pending';
  new.admin_note := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end $$;
create trigger mofaser_applications_guard before insert on public.mofaser_applications
  for each row execute function public.guard_application_insert();

-- 4. Internal jobs are for pg_cron only. housekeeping() could otherwise be
--    called by anyone through the API and wake the maintenance function (cost).
revoke execute on function public.housekeeping() from public, anon, authenticated;

-- 5. Indexes for hot paths: chat screen + my_conversations() look orders up by
--    conversation; housekeeping() (every 15 min) filters by status + time.
create index if not exists orders_conversation_idx on public.orders (conversation_id) where conversation_id is not null;
create index if not exists orders_answered_idx on public.orders (answered_at) where status = 'answered';
create index if not exists orders_pending_payment_idx on public.orders (created_at) where status = 'pending_payment';
create index if not exists orders_refund_pending_idx on public.orders (id) where status = 'refund_pending';
