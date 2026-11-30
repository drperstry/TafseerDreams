-- Daily free interpretation quota per interpreter. An interpreter can cap how
-- many free requests they accept per day (null = no cap). The day resets at
-- midnight Makkah time. Enforced in SQL (also for the payments Edge Function,
-- which inserts with the service role), so it cannot be bypassed.
alter table public.profiles
  add column if not exists daily_free_quota int check (daily_free_quota between 1 and 500);

-- Fast count of today's free orders per interpreter.
create index if not exists orders_free_daily_idx on public.orders (mofaser_id, created_at)
  where payment_method = 'free';

-- Start of the current Makkah day, as timestamptz.
create or replace function public.makkah_day_start() returns timestamptz
language sql stable set search_path = public as $$
  select date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
$$;

create or replace function public.free_orders_today(mofaser uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.orders
   where mofaser_id = mofaser and payment_method = 'free' and created_at >= public.makkah_day_start();
$$;

create or replace function public.guard_free_quota() returns trigger
language plpgsql security definer set search_path = public as $$
declare quota int;
begin
  select daily_free_quota into quota from public.profiles where id = new.mofaser_id;
  if quota is null then return new; end if;
  -- Serialize concurrent free requests for the same interpreter so the cap holds.
  perform pg_advisory_xact_lock(hashtextextended('free_quota:' || new.mofaser_id::text, 0));
  if public.free_orders_today(new.mofaser_id) >= quota then
    raise exception 'free_quota_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger orders_free_quota before insert on public.orders
  for each row when (new.payment_method = 'free')
  execute function public.guard_free_quota();

-- Free requests left today for one interpreter (null = unlimited). One call
-- when an interpreter's profile opens, only if they set a cap.
create or replace function public.free_quota_left(mofaser uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when p.daily_free_quota is null then null
              else greatest(0, p.daily_free_quota - public.free_orders_today(p.id)) end
    from public.profiles p where p.id = mofaser;
$$;

revoke execute on function public.free_orders_today(uuid) from public, anon, authenticated;
revoke execute on function public.guard_free_quota() from public, anon, authenticated;
revoke execute on function public.free_quota_left(uuid) from public, anon;
grant execute on function public.free_quota_left(uuid) to authenticated;
