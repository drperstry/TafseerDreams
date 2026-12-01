-- Mada / Moyasar payments for Saudi Arabia.
--
-- Orders paid with payment_method = 'mada' go through a Moyasar hosted invoice
-- (mada, Visa/Mastercard, Apple Pay, STC Pay on Moyasar's checkout page). The
-- payments function creates the invoice and stores its id in
-- orders.provider_payment_id; the moyasar-webhook function re-fetches the
-- invoice from Moyasar and activates the order with activate_order().
-- Admin switch feature_mada is off by default until the Moyasar keys are set.

-- 1. Switch (default off: needs MOYASAR_SECRET_KEY first).
alter table public.app_settings
  add column if not exists feature_mada boolean not null default false;

-- 2. Which processor took the money, and the processor's id for it.
alter table public.orders
  add column if not exists payment_provider text,
  add column if not exists provider_payment_id text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_payment_provider_check') then
    alter table public.orders add constraint orders_payment_provider_check
      check (payment_provider in ('stripe', 'moyasar', 'bank'));
  end if;
end $$;

update public.orders set payment_provider = 'stripe'
 where payment_provider is null and payment_intent_id is not null;
update public.orders set payment_provider = 'bank'
 where payment_provider is null and payment_method = 'bank_transfer';

create unique index if not exists orders_provider_payment_id_key
  on public.orders (payment_provider, provider_payment_id) where provider_payment_id is not null;

-- 3. Allow payment_method 'mada' (same pattern as migration 018).
do $$ declare c text; begin
  for c in select conname from pg_constraint
   where conrelid = 'public.orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%payment_method%'
  loop
    execute format('alter table public.orders drop constraint %I', c);
  end loop;
end $$;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('apple_pay', 'google_pay', 'card', 'bank_transfer', 'mada', 'free', 'credit'));

-- 4. The provider follows from the method (set in SQL so every insert path agrees),
--    and mada orders need the switch on.
create or replace function public.orders_payment_provider() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.payment_provider := case
    when new.payment_method = 'mada' then 'moyasar'
    when new.payment_method = 'bank_transfer' then 'bank'
    when new.payment_method in ('apple_pay', 'google_pay', 'card') then 'stripe'
    else null
  end;
  if new.payment_method = 'mada' then
    perform public.require_feature('mada');
  end if;
  return new;
end $$;
revoke execute on function public.orders_payment_provider() from public, anon, authenticated;
drop trigger if exists orders_payment_provider on public.orders;
create trigger orders_payment_provider before insert on public.orders
  for each row execute function public.orders_payment_provider();

-- The processor id is written once (by the payments function, service role).
create or replace function public.orders_provider_id_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.payment_provider is distinct from old.payment_provider
     or (old.provider_payment_id is not null and new.provider_payment_id is distinct from old.provider_payment_id) then
    raise exception 'provider_payment_id_locked' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.orders_provider_id_guard() from public, anon, authenticated;
drop trigger if exists orders_provider_id_guard on public.orders;
create trigger orders_provider_id_guard before update of payment_provider, provider_payment_id on public.orders
  for each row execute function public.orders_provider_id_guard();

-- 5. Bundles bought with mada also grant their credits (latest definition from 019 + 'mada').
create or replace function public.bundle_on_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status = old.status then return new; end if;

  if new.status in ('answered', 'completed') and old.status not in ('answered', 'completed')
     and new.payment_method in ('apple_pay', 'google_pay', 'card', 'bank_transfer', 'mada') then
    n := coalesce(new.bundle_size, (select bundle_size from public.services where id = new.service_id));
    if n > 1 then
      insert into public.bundle_credits (user_id, mofaser_id, service_id, source_order_id, total, remaining)
      values (new.user_id, new.mofaser_id, new.service_id, new.id, n - 1, n - 1)
      on conflict (source_order_id) do nothing;
      if found then
        insert into public.notifications (user_id, title, body, data)
        values (new.user_id, 'رصيد الباقة جاهز', 'يمكنك إرسال رؤاك القادمة من رصيد باقتك',
                jsonb_build_object('type', 'bundle', 'mofaser_id', new.mofaser_id));
      end if;
    end if;
  end if;

  if new.status in ('refunded', 'cancelled', 'expired') and old.status not in ('refunded', 'cancelled', 'expired') then
    if new.bundle_credit_id is not null then
      update public.bundle_credits set remaining = least(total, remaining + 1)
       where id = new.bundle_credit_id and not revoked;
    end if;
    if new.status = 'refunded' then
      update public.bundle_credits set remaining = 0, revoked = true where source_order_id = new.id;
    end if;
    update public.call_slots set order_id = null where order_id = new.id and starts_at > now();
  end if;
  return new;
end $$;
revoke execute on function public.bundle_on_order_status() from public, anon, authenticated;

-- 6. English text for the admin alert the Moyasar webhook sends.
create or replace function public.moyasar_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := case new.title
      when '⚠️ استرداد من لوحة ميسر' then '⚠️ Refund made in the Moyasar dashboard'
      else new.title end;
  end if;
  return new;
end $$;
revoke execute on function public.moyasar_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_moyasar_en on public.notifications;
create trigger notifications_moyasar_en before insert on public.notifications
  for each row when (new.title = '⚠️ استرداد من لوحة ميسر')
  execute function public.moyasar_notification_en();
