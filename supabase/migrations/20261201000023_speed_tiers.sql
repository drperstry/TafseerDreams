-- Speed tiers: an interpreter can offer a paid text service at extra answer
-- times (e.g. within 6h / 24h / 48h), each with its own price. The dreamer
-- picks one before paying; the payments Edge Function prices the order from the
-- tier row (never from the client) and stores orders.tier_hours; activate_order
-- sets due_at = paid time + tier hours. The service's own price/SLA stays the
-- "standard" option (tier_hours null).
--
-- Rules (enforced here, also for the service role):
--   * tiers only on non-bundle (bundle_size = 1), paid (price > 0) text services;
--     so bundle credits and the daily free quota never meet a tier.
--   * allowed hours are admin-configurable: app_settings.speed_tier_hours.
--   * tier price >= app_settings.min_price_cents (interpreters; admins exempt).
--   * admin switch app_settings.feature_speed_tiers.
-- Unanswered: the existing SLA refund applies (due_at from the tier). When a
-- text order that missed its deadline is refunded, the dreamer is offered to
-- resend the same dream to another interpreter (notification type 'reassign');
-- no money moves automatically.

alter table public.app_settings
  add column if not exists feature_speed_tiers boolean not null default true,
  add column if not exists speed_tier_hours int[] not null default '{6,24,48}'
    check (cardinality(speed_tier_hours) between 1 and 6
           and 1 <= all (speed_tier_hours) and 168 >= all (speed_tier_hours));

create table if not exists public.service_tiers (
  service_id uuid not null references public.services (id) on delete cascade,
  hours int not null check (hours between 1 and 168),
  price_cents int not null check (price_cents > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (service_id, hours)
);

alter table public.service_tiers enable row level security;
-- Readable whenever the service itself is readable (services RLS applies in the subquery).
create policy service_tiers_read on public.service_tiers for select
  using (exists (select 1 from public.services s where s.id = service_id));
create policy service_tiers_write on public.service_tiers for all
  using (public.is_admin() or exists (select 1 from public.services s where s.id = service_id and s.mofaser_id = auth.uid()))
  with check (public.is_admin() or exists (select 1 from public.services s where s.id = service_id and s.mofaser_id = auth.uid()));

create or replace function public.guard_service_tier() returns trigger
language plpgsql security definer set search_path = public as $$
declare s public.services; st public.app_settings;
begin
  if tg_op = 'UPDATE' and new.service_id <> old.service_id then
    raise exception 'tier service cannot change';
  end if;
  if coalesce(auth.role(), 'service_role') = 'service_role' or public.is_admin() then return new; end if;
  if not new.active then return new; end if;
  perform public.require_feature('speed_tiers');
  select * into s from public.services where id = new.service_id;
  select * into st from public.app_settings where id = 1;
  if not exists (select 1 from public.profiles where id = s.mofaser_id and role = 'mofaser' and not is_suspended) then
    raise exception 'only active mofasers can offer services';
  end if;
  if s.kind <> 'text' or s.bundle_size > 1 or s.price_cents = 0 then
    raise exception 'speed tiers are only for paid single text services';
  end if;
  if not (new.hours = any (st.speed_tier_hours)) then
    raise exception 'tier hours not allowed';
  end if;
  if new.price_cents < st.min_price_cents then
    raise exception 'price below platform minimum';
  end if;
  return new;
end $$;
drop trigger if exists service_tiers_guard on public.service_tiers;
create trigger service_tiers_guard before insert or update on public.service_tiers
  for each row execute function public.guard_service_tier();
revoke execute on function public.guard_service_tier() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Orders: the chosen tier.
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists tier_hours int check (tier_hours between 1 and 168);

-- Validated for every insert (orders are written by the payments function).
create or replace function public.guard_order_tier() returns trigger
language plpgsql security definer set search_path = public as $$
declare s public.services; tier_price int; allowed int[];
begin
  if new.tier_hours is null then return new; end if;
  perform public.require_feature('speed_tiers');
  if new.payment_method in ('credit', 'free') then
    raise exception 'tier_unavailable' using errcode = 'P0001';
  end if;
  select * into s from public.services where id = new.service_id;
  select speed_tier_hours into allowed from public.app_settings where id = 1;
  if s.kind <> 'text' or s.bundle_size > 1 or s.price_cents = 0 or not (new.tier_hours = any (allowed)) then
    raise exception 'tier_unavailable' using errcode = 'P0001';
  end if;
  select price_cents into tier_price from public.service_tiers
   where service_id = new.service_id and hours = new.tier_hours and active;
  -- Price may be lower than the tier price (offer discount), never higher, never free.
  if tier_price is null or new.price_cents <= 0 or new.price_cents > tier_price then
    raise exception 'tier_unavailable' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists orders_speed_tier on public.orders;
create trigger orders_speed_tier before insert on public.orders
  for each row execute function public.guard_order_tier();
revoke execute on function public.guard_order_tier() from public, anon, authenticated;

-- Activation: due_at = paid time + tier hours (else the service SLA).
-- Latest definition: 20261201000020_admin_policies_hardening.sql.
create or replace function public.activate_order(oid uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o public.orders; svc_title text; sla int; conv uuid; ctx text;
begin
  select * into o from public.orders where id = oid for update;
  if not found then return null; end if;
  if o.status <> 'pending_payment' then return o.conversation_id; end if;
  select title, sla_hours into svc_title, sla from public.services where id = o.service_id;

  insert into public.conversations (kind, subject, created_by)
  values ('consultation', coalesce(svc_title, 'تفسير رؤيا'), o.user_id)
  returning id into conv;
  insert into public.conversation_members (conversation_id, user_id)
  values (conv, o.user_id), (conv, o.mofaser_id)
  on conflict do nothing;

  update public.orders
     set status = 'paid', paid_at = now(),
         due_at = now() + make_interval(hours => coalesce(o.tier_hours, sla, 24)), conversation_id = conv
   where id = oid;

  select string_agg(format('• %s: %s', key, value), E'\n') into ctx
    from jsonb_each_text(coalesce(o.dreamer_context, '{}'::jsonb)) where coalesce(value, '') <> '';
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (conv, o.user_id, 'system', E'🌙 الرؤيا:\n' || o.dream_text || coalesce(E'\n\n' || ctx, ''));

  if o.price_cents > 0 then
    insert into public.ledger_entries (order_id, mofaser_id, kind, amount_cents, currency)
    values (oid, o.mofaser_id, 'earning', o.mofaser_earnings_cents, o.currency),
           (oid, null, 'commission', o.commission_cents, o.currency);
  end if;

  insert into public.notifications (user_id, title, body, data)
  values (o.mofaser_id, 'طلب تفسير جديد', coalesce(svc_title, ''),
          jsonb_build_object('type', 'order', 'order_id', oid, 'conversation_id', conv));
  return conv;
end $$;
revoke execute on function public.activate_order(uuid) from public, anon, authenticated;
grant execute on function public.activate_order(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Reassign: a text order refunded after missing its deadline (refund_pending ->
-- refunded) gets one notification offering to resend the dream to another
-- interpreter. The app opens order/new prefilled; the dreamer pays again.
-- ---------------------------------------------------------------------------
create or replace function public.offer_reassign_on_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, title, body, data)
  values (new.user_id, 'أرسل رؤياك لمفسر آخر', 'لم يصلك الرد في الوقت المحدد. يمكنك إرسال الرؤيا نفسها لمفسر آخر',
          jsonb_build_object('type', 'reassign', 'order_id', new.id));
  return new;
end $$;
drop trigger if exists orders_offer_reassign on public.orders;
create trigger orders_offer_reassign after update of status on public.orders
  for each row when (new.status = 'refunded' and old.status = 'refund_pending' and new.service_kind = 'text')
  execute function public.offer_reassign_on_refund();
revoke execute on function public.offer_reassign_on_refund() from public, anon, authenticated;

create or replace function public.reassign_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Send your dream to another interpreter';
    new.body := 'Your answer did not arrive in time. You can send the same dream to another interpreter';
  end if;
  return new;
end $$;
drop trigger if exists notifications_reassign_en on public.notifications;
create trigger notifications_reassign_en before insert on public.notifications
  for each row when (new.title = 'أرسل رؤياك لمفسر آخر')
  execute function public.reassign_notification_en();
revoke execute on function public.reassign_notification_en() from public, anon, authenticated;
