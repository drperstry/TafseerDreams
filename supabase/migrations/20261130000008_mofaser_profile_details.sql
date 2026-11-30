-- Richer interpreter profile: years of experience, contact hours, and
-- achievements (dreams that came true, profile views). Counters are kept by
-- SQL triggers so the app reads them from the profile row (no extra calls).
alter table public.profiles
  add column if not exists years_experience int check (years_experience between 0 and 80),
  add column if not exists contact_hours text check (length(contact_hours) <= 200),
  add column if not exists fulfilled_count int not null default 0,
  add column if not exists profile_views int not null default 0;

alter table public.orders add column if not exists dream_fulfilled_at timestamptz;

-- Google sign-in can be turned off by admins (the app hides the button).
alter table public.app_settings add column if not exists feature_google_signin boolean not null default true;

-- Counters are server-only.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' or public.is_admin() or pg_trigger_depth() > 1 then
    new.updated_at := now();
    return new;
  end if;
  if new.role is distinct from old.role
     or new.is_verified is distinct from old.is_verified
     or new.is_suspended is distinct from old.is_suspended
     or new.commission_override is distinct from old.commission_override
     or new.stripe_account_id is distinct from old.stripe_account_id
     or new.rating_avg is distinct from old.rating_avg
     or new.rating_count is distinct from old.rating_count
     or new.followers_count is distinct from old.followers_count
     or new.completed_orders is distinct from old.completed_orders
     or new.fulfilled_count is distinct from old.fulfilled_count
     or new.profile_views is distinct from old.profile_views then
    raise exception 'not allowed to change protected profile fields';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- "My dream came true": the dreamer marks an answered/completed order once.
create or replace function public.mark_dream_fulfilled(oid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.orders set dream_fulfilled_at = now()
   where id = oid and user_id = auth.uid() and status in ('answered', 'completed') and dream_fulfilled_at is null;
  if not found then raise exception 'cannot mark this order'; end if;
end $$;

create or replace function public.after_dream_fulfilled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set fulfilled_count = fulfilled_count + 1 where id = new.mofaser_id;
  return new;
end $$;
create trigger orders_dream_fulfilled after update of dream_fulfilled_at on public.orders
  for each row when (old.dream_fulfilled_at is null and new.dream_fulfilled_at is not null)
  execute function public.after_dream_fulfilled();

-- Profile views: at most one per viewer per interpreter per day (no spam counting).
create table public.profile_views (
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  primary key (mofaser_id, viewer_id, day)
);
alter table public.profile_views enable row level security; -- no policies: written only via the RPC below

create or replace function public.after_profile_view() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set profile_views = profile_views + 1 where id = new.mofaser_id;
  return new;
end $$;
create trigger profile_views_count after insert on public.profile_views
  for each row execute function public.after_profile_view();

-- Called once when a profile screen opens (no polling).
create or replace function public.record_profile_view(mofaser uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.profile_views (mofaser_id, viewer_id)
  select mofaser, auth.uid()
   where auth.uid() is not null and auth.uid() <> mofaser
     and exists (select 1 from public.profiles where id = mofaser and role = 'mofaser')
  on conflict do nothing;
$$;
