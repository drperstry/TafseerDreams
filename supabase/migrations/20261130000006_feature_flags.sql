-- Admin-configurable feature switches. Each switch is a boolean column on the
-- single app_settings row (readable by everyone, editable by admins only), and
-- is enforced here in SQL so disabled features are blocked for every client,
-- including Edge Functions running with the service role.
alter table public.app_settings
  add column feature_new_orders boolean not null default true,            -- accept new requests at all
  add column feature_text_orders boolean not null default true,           -- written interpretations
  add column feature_voice_calls boolean not null default true,           -- live call services
  add column feature_express boolean not null default true,               -- express (fast SLA) services
  add column feature_offers boolean not null default true,                -- mofaser offers pushed to followers
  add column feature_follows boolean not null default true,               -- following interpreters
  add column feature_reviews boolean not null default true,               -- new ratings & reviews
  add column feature_mofaser_applications boolean not null default true,  -- "become a mofaser" applications
  add column feature_support_tickets boolean not null default true,       -- new support tickets
  add column feature_passkeys boolean not null default true;              -- passkey registration / sign-in

create or replace function public.feature_enabled(flag text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (to_jsonb(s) ->> ('feature_' || flag))::boolean from public.app_settings s where id = 1), true);
$$;

create or replace function public.require_feature(flag text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.feature_enabled(flag) then
    raise exception 'feature disabled: %', flag using hint = 'feature_disabled';
  end if;
end $$;

-- Orders: checked for everyone (orders are created by the payments function).
create or replace function public.guard_order_features() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_feature('new_orders');
  if new.service_kind = 'text' then perform public.require_feature('text_orders'); end if;
  if new.service_kind = 'voice_call' then perform public.require_feature('voice_calls'); end if;
  if exists (select 1 from public.services where id = new.service_id and is_express) then
    perform public.require_feature('express');
  end if;
  return new;
end $$;
create trigger orders_features before insert on public.orders
  for each row execute function public.guard_order_features();

-- Services: mofasers cannot publish services of a disabled kind (admins can).
create or replace function public.guard_service_features() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not new.active or coalesce(auth.role(), 'service_role') = 'service_role' or public.is_admin() then return new; end if;
  if new.kind = 'text' then perform public.require_feature('text_orders'); end if;
  if new.kind = 'voice_call' then perform public.require_feature('voice_calls'); end if;
  if new.is_express then perform public.require_feature('express'); end if;
  return new;
end $$;
create trigger services_features before insert or update on public.services
  for each row execute function public.guard_service_features();

-- Simple per-table switches.
create or replace function public.guard_feature() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'conversations' then
    if new.kind <> 'support' then return new; end if;
  end if;
  perform public.require_feature(tg_argv[0]);
  return new;
end $$;
create trigger offers_feature before insert on public.offers
  for each row execute function public.guard_feature('offers');
create trigger follows_feature before insert on public.follows
  for each row execute function public.guard_feature('follows');
create trigger reviews_feature before insert on public.reviews
  for each row execute function public.guard_feature('reviews');
create trigger applications_feature before insert on public.mofaser_applications
  for each row execute function public.guard_feature('mofaser_applications');
create trigger support_feature before insert on public.conversations
  for each row execute function public.guard_feature('support_tickets');
