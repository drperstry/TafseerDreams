-- Question bundles: an interpreter can sell a service as a prepaid bundle of N
-- interpretations (services.bundle_size). The dreamer pays the bundle price once
-- through the normal order flow (first dream included). When that first order
-- is answered, N-1 credits are granted for the same service; each later request
-- can be sent with a credit instead of paying (payment_method = 'credit').
-- Granting only after the first answer means an SLA refund of the bundle order
-- can never leave the dreamer with both the money and free credits.
-- Everything is enforced in SQL (also for the payments Edge Function).

alter table public.app_settings
  add column if not exists feature_bundles boolean not null default true;

alter table public.services
  add column if not exists bundle_size int not null default 1 check (bundle_size between 1 and 20);

create table public.bundle_credits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  source_order_id uuid not null unique references public.orders (id) on delete cascade,
  total int not null check (total between 1 and 19),
  remaining int not null check (remaining >= 0),
  revoked boolean not null default false,
  expires_at timestamptz not null default now() + interval '365 days',
  created_at timestamptz not null default now(),
  check (remaining <= total)
);
create index bundle_credits_user_idx on public.bundle_credits (user_id, service_id) where remaining > 0;

alter table public.bundle_credits enable row level security;
-- Dreamers see their own credits; interpreters see credits for their services. No client writes.
create policy bundle_credits_read on public.bundle_credits for select
  using (user_id = auth.uid() or mofaser_id = auth.uid() or public.is_admin());

alter table public.orders
  add column if not exists bundle_credit_id uuid references public.bundle_credits (id);

-- Allow the new payment method.
do $$ declare c text; begin
  select conname into c from pg_constraint
   where conrelid = 'public.orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%payment_method%';
  if c is not null then execute format('alter table public.orders drop constraint %I', c); end if;
end $$;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('apple_pay', 'google_pay', 'card', 'bank_transfer', 'free', 'credit'));

-- Redeem: an order paid with a credit takes one from the dreamer's oldest
-- valid credit for that service (row lock, so two requests can't share one).
create or replace function public.redeem_bundle_credit() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if new.payment_method is distinct from 'credit' then
    -- Buying a bundle is also behind the switch.
    if exists (select 1 from public.services where id = new.service_id and bundle_size > 1) then
      perform public.require_feature('bundles');
    end if;
    return new;
  end if;
  perform public.require_feature('bundles');
  select id into cid from public.bundle_credits
   where user_id = new.user_id and service_id = new.service_id and mofaser_id = new.mofaser_id
     and remaining > 0 and not revoked and expires_at > now()
   order by expires_at
   limit 1
   for update;
  if cid is null then raise exception 'no_bundle_credit' using errcode = 'P0001'; end if;
  update public.bundle_credits set remaining = remaining - 1 where id = cid;
  new.bundle_credit_id := cid;
  new.price_cents := 0;
  new.commission_cents := 0;
  new.mofaser_earnings_cents := 0;
  return new;
end $$;
create trigger orders_bundle_redeem before insert on public.orders
  for each row execute function public.redeem_bundle_credit();

-- Status changes: grant credits once the bundle order is answered; give a credit
-- back if a credit order is refunded or cancelled; revoke unused credits if the
-- bundle order itself is refunded (the dreamer got the bundle price back).
create or replace function public.bundle_on_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status = old.status then return new; end if;

  if new.status in ('answered', 'completed') and old.status not in ('answered', 'completed')
     and new.payment_method in ('apple_pay', 'google_pay', 'card', 'bank_transfer') then
    select bundle_size into n from public.services where id = new.service_id;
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
  end if;
  return new;
end $$;
create trigger orders_bundle_status after update of status on public.orders
  for each row execute function public.bundle_on_order_status();

-- English text for the new notification (see notifications_localize).
create or replace function public.bundle_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.title = 'رصيد الباقة جاهز'
     and exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Your bundle credits are ready';
    new.body := 'You can send your next dreams using your bundle credits';
  end if;
  return new;
end $$;
create trigger notifications_bundle_en before insert on public.notifications
  for each row when (new.title = 'رصيد الباقة جاهز')
  execute function public.bundle_notification_en();

revoke execute on function public.redeem_bundle_credit() from public, anon, authenticated;
revoke execute on function public.bundle_on_order_status() from public, anon, authenticated;
revoke execute on function public.bundle_notification_en() from public, anon, authenticated;
