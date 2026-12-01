-- Admin-configurable refund policies + follow-ups from the 2026-12-01 release audit.
-- Each block is one item; functions are redefined from their latest version.

-- ---------------------------------------------------------------------------
-- 1. Refund policies (admin-editable on the single app_settings row)
-- ---------------------------------------------------------------------------
alter table public.app_settings
  add column if not exists sla_grace_hours int not null default 48 check (sla_grace_hours between 0 and 720),
  add column if not exists bundle_refund_mode text not null default 'full' check (bundle_refund_mode in ('full', 'unused_only'));

-- 1a. In-progress orders are refunded `sla_grace_hours` after the deadline (was a fixed 48h).
--     Latest definition: 20261201000019_release_audit.sql.
create or replace function public.housekeeping() returns void
language plpgsql security definer set search_path = public as $$
declare grace interval := make_interval(hours => coalesce((select sla_grace_hours from public.app_settings where id = 1), 48));
begin
  delete from public.passkey_challenges where expires_at < now();
  update public.orders set status = 'completed', completed_at = now()
   where status = 'answered' and answered_at < now() - interval '72 hours';
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and payment_method is distinct from 'bank_transfer' and created_at < now() - interval '2 hours';
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and payment_method = 'bank_transfer' and created_at < now() - interval '72 hours';
  update public.orders set status = 'refund_pending'
   where (status = 'paid' and due_at < now())
      or (status = 'in_progress' and due_at < now() - grace);
  delete from public.notifications where created_at < now() - interval '120 days';
  if exists (select 1 from public.orders where status = 'refund_pending') then
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/maintenance',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
                 (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
      body := '{}'::jsonb);
  end if;
end $$;
revoke execute on function public.housekeeping() from public, anon, authenticated;

-- 1b. Amount to refund for an order. Non-bundle orders and mode 'full': the whole
--     price. Mode 'unused_only' on a bundle: only the unused share, where used =
--     the bundle order itself (if it was answered) + credits spent on orders that
--     were not refunded/cancelled/expired. Called by _shared/refunds.ts.
create or replace function public.bundle_refund_cents(oid uuid) returns int
language sql stable security definer set search_path = public as $$
  select case
    when s.bundle_refund_mode = 'unused_only' and coalesce(o.bundle_size, 1) > 1 then
      round(o.price_cents::numeric * greatest(o.bundle_size - least(
        (case when o.answered_at is not null then 1 else 0 end)
        + (select count(*) from public.orders r join public.bundle_credits bc on bc.id = r.bundle_credit_id
            where bc.source_order_id = o.id and r.status not in ('refunded', 'cancelled', 'expired')),
        o.bundle_size), 0) / o.bundle_size)::int
    else o.price_cents end
  from public.orders o cross join public.app_settings s
  where o.id = oid and s.id = 1;
$$;
revoke execute on function public.bundle_refund_cents(uuid) from public, anon, authenticated;
grant execute on function public.bundle_refund_cents(uuid) to service_role;

-- English text for the partial-refund notifications (see notifications_localize).
create or replace function public.refund_policy_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.body := case new.body
      when 'أعدنا لك قيمة الأسئلة غير المستخدمة من باقتك' then 'We refunded the unused questions of your bundle'
      when 'سنعيد لك قيمة الأسئلة غير المستخدمة من باقتك بحوالة بنكية قريباً' then 'We will send the value of the unused questions of your bundle back to you by bank transfer soon'
      when 'استُخدمت الباقة بالكامل، فلا يوجد مبلغ متبقٍ للاسترداد' then 'Your bundle was fully used, so there is nothing left to refund'
      else new.body end;
  end if;
  return new;
end $$;
create trigger notifications_refund_policy_en before insert on public.notifications
  for each row when (new.body in ('أعدنا لك قيمة الأسئلة غير المستخدمة من باقتك',
                                  'سنعيد لك قيمة الأسئلة غير المستخدمة من باقتك بحوالة بنكية قريباً',
                                  'استُخدمت الباقة بالكامل، فلا يوجد مبلغ متبقٍ للاسترداد'))
  execute function public.refund_policy_notification_en();
revoke execute on function public.refund_policy_notification_en() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Order activation in one transaction (was several Edge Function writes).
--    Called by _shared/orders.ts after payment (Stripe webhook, admin bank
--    transfer confirmation) or right away for free/credit orders. Idempotent.
-- ---------------------------------------------------------------------------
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
     set status = 'paid', paid_at = now(), due_at = now() + make_interval(hours => coalesce(sla, 24)), conversation_id = conv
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
-- 3a. Offers: daily cap in SQL (an advisory lock per interpreter serialises
--     concurrent inserts, so two parallel requests can't both pass the count).
-- ---------------------------------------------------------------------------
create or replace function public.guard_offer_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('offers:' || new.mofaser_id::text));
  if new.expires_at is not null and (new.expires_at <= now() or new.expires_at > now() + interval '30 days') then
    raise exception 'invalid_expiry' using errcode = 'P0001';
  end if;
  if (select count(*) from public.offers where mofaser_id = new.mofaser_id and created_at > now() - interval '24 hours')
     >= coalesce((select max_offers_per_day from public.app_settings where id = 1), 2) then
    raise exception 'daily_offer_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger offers_daily_limit before insert on public.offers
  for each row execute function public.guard_offer_limit();
revoke execute on function public.guard_offer_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3b. Broadcasts: one statement writes the broadcast and every inbox row
--     (silent, so the per-row push trigger stays quiet), then a single pg_net
--     call asks the push function to fan out (Expo, 100 per request).
-- ---------------------------------------------------------------------------
alter table public.broadcasts add column if not exists target_user_id uuid references public.profiles (id) on delete set null;

create or replace function public.admin_broadcast(audience text, title text, body text, target uuid default null)
returns int
language plpgsql security definer set search_path = public as $$
declare bid uuid; n int; aud text := coalesce(nullif(audience, ''), 'all');
        t text := left(trim(coalesce(title, '')), 120); b text := left(trim(coalesce(body, '')), 1000);
        url text; key text;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  if t = '' or b = '' then raise exception 'title and message required'; end if;
  if aud not in ('mofasers', 'users', 'all') then raise exception 'invalid audience'; end if;
  if target is not null then aud := 'all'; end if;

  with bc as (
    insert into public.broadcasts (admin_id, audience, title, body, target_user_id)
    values (auth.uid(), aud, t, b, target)
    returning id
  ), ins as (
    insert into public.notifications (user_id, title, body, data)
    select p.id, t, b, jsonb_build_object('type', 'broadcast', 'broadcast_id', bc.id, 'silent', 'true')
      from public.profiles p cross join bc
     where case when target is not null then p.id = target
                when aud = 'mofasers' then p.role = 'mofaser'
                when aud = 'users' then p.role = 'user'
                else p.role in ('user', 'mofaser') end
    returning 1
  )
  select bc.id, (select count(*) from ins) into bid, n from bc;
  update public.broadcasts set recipients = n where id = bid;

  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';
  if n > 0 and url is not null and key is not null then
    perform net.http_post(
      url := url || '/functions/v1/push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
      body := jsonb_build_object('action', 'dispatch_broadcast', 'broadcast_id', bid));
  end if;
  return n;
end $$;
revoke execute on function public.admin_broadcast(text, text, text, uuid) from public, anon;
grant execute on function public.admin_broadcast(text, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Rate limits. Latest definitions: add_complaint_message in
--    20261130000009_phone_bank_complaints.sql, open_support_ticket in init.
-- ---------------------------------------------------------------------------
alter table public.complaints add column if not exists admins_notified_at timestamptz;
create index if not exists complaint_messages_author_idx on public.complaint_messages (author_id, created_at) where sender = 'user';

create or replace function public.add_complaint_message(cid uuid, body text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.complaints;
begin
  select * into c from public.complaints where id = cid for update;
  if not found then raise exception 'complaint not found'; end if;
  if length(trim(coalesce(body, ''))) = 0 then raise exception 'empty message'; end if;
  if public.is_admin() then
    insert into public.complaint_messages (complaint_id, sender, author_id, body) values (cid, 'admin', auth.uid(), left(trim(body), 4000));
    update public.complaints set status = case when status = 'open' then 'in_review' else status end, updated_at = now() where id = cid;
  elsif c.user_id = auth.uid() then
    if (select count(*) from public.complaint_messages m
         where m.author_id = auth.uid() and m.sender = 'user' and m.created_at > now() - interval '24 hours') >= 30 then
      raise exception 'too_many_messages' using errcode = 'P0001';
    end if;
    insert into public.complaint_messages (complaint_id, sender, author_id, body) values (cid, 'user', auth.uid(), left(trim(body), 4000));
    -- writing on a closed complaint reopens it
    update public.complaints set status = case when status in ('resolved', 'rejected') then 'open' else status end,
                                 resolved_at = case when status in ('resolved', 'rejected') then null else resolved_at end,
                                 updated_at = now() where id = cid;
    -- admins hear about a burst of replies once per 10 minutes (opening counts as a notice)
    if coalesce(c.admins_notified_at, c.created_at) < now() - interval '10 minutes' then
      update public.complaints set admins_notified_at = now() where id = cid;
      perform public.notify_admins(format('📮 رد على الشكوى #%s', c.number), left(trim(body), 140),
                                   jsonb_build_object('type', 'complaint', 'complaint_id', cid));
    end if;
  else
    raise exception 'not allowed';
  end if;
end $$;

create index if not exists conversations_support_open_idx on public.conversations (created_by) where kind = 'support' and is_open;

create or replace function public.open_support_ticket(subject text, first_message text)
returns uuid language plpgsql security definer set search_path = public as $$
declare conv uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if length(trim(coalesce(first_message, ''))) = 0 then raise exception 'empty message'; end if;
  perform pg_advisory_xact_lock(hashtext('support:' || auth.uid()::text));
  if (select count(*) from public.conversations c
       where c.kind = 'support' and c.created_by = auth.uid() and c.is_open) >= 5 then
    raise exception 'too_many_open_tickets' using errcode = 'P0001';
  end if;
  insert into public.conversations (kind, subject, created_by)
  values ('support', nullif(left(trim(coalesce(subject, '')), 160), ''), auth.uid()) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) values (conv, auth.uid());
  insert into public.conversation_members (conversation_id, user_id)
    select conv, id from public.profiles where role = 'admin' on conflict do nothing;
  insert into public.messages (conversation_id, sender_id, kind, body) values (conv, auth.uid(), 'text', left(trim(first_message), 8000));
  return conv;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Chat pushes collapse: while the recipient still has an unread "message"
--    notification for this chat from the last 10 minutes, that row is updated
--    (no new row, so no new push). Latest definition: 20261201000019.
-- ---------------------------------------------------------------------------
create or replace function public.notify_new_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare sender_name text; r record; preview text;
begin
  if new.kind = 'system' then return null; end if;
  select display_name into sender_name from public.profiles where id = new.sender_id;
  preview := case new.kind when 'voice' then '🎤 رسالة صوتية' else left(new.body, 140) end;
  for r in
    select cm.user_id, public.anonymous_to(cm.user_id, new.sender_id, new.conversation_id) as hidden
      from public.conversation_members cm
     where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id and not cm.muted
  loop
    update public.notifications n set body = preview
     where n.id = (select x.id from public.notifications x
                    where x.user_id = r.user_id and x.read_at is null
                      and x.created_at > now() - interval '10 minutes'
                      and x.data ->> 'type' = 'message'
                      and x.data ->> 'conversation_id' = new.conversation_id::text
                    order by x.created_at desc limit 1);
    if not found then
      insert into public.notifications (user_id, title, body, data)
      values (r.user_id,
              case when r.hidden then 'رسالة جديدة' else coalesce(sender_name, 'رسالة جديدة') end,
              preview,
              jsonb_build_object('type', 'message', 'conversation_id', new.conversation_id));
    end if;
  end loop;
  return null;
end $$;
revoke execute on function public.notify_new_message() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Column privacy: clients can't read payout account ids or per-interpreter
--    commission. New profile columns must be added to this grant list.
-- ---------------------------------------------------------------------------
revoke select on public.profiles from anon, authenticated;
grant select (id, role, display_name, avatar_url, bio, specialties, languages, is_available, is_verified, is_suspended,
              rating_avg, rating_count, followers_count, completed_orders, avg_response_minutes, locale, created_at,
              updated_at, years_experience, contact_hours, fulfilled_count, profile_views, daily_free_quota)
  on public.profiles to anon, authenticated;

-- Own payout onboarding state, as a boolean only.
create or replace function public.my_payout_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('connected', coalesce((select stripe_account_id is not null from public.profiles where id = auth.uid()), false));
$$;
revoke execute on function public.my_payout_status() from public, anon;
grant execute on function public.my_payout_status() to authenticated;

-- Admin user list: per-interpreter commission overrides.
create or replace function public.admin_commission_overrides(ids uuid[])
returns table (id uuid, commission_override numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return query select p.id, p.commission_override from public.profiles p where p.id = any(ids);
end $$;
revoke execute on function public.admin_commission_overrides(uuid[]) from public, anon;
grant execute on function public.admin_commission_overrides(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Voice-call length enforced server-side. The calls function opens a
--    session with the first token of a consultation; later tokens only get the
--    remaining minutes. A per-minute pure-SQL cron job wakes the calls function
--    (action end_overdue) only when a session ran past its end; it deletes the
--    LiveKit room, which disconnects everyone.
-- ---------------------------------------------------------------------------
create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  ended_at timestamptz
);
create index if not exists call_sessions_open_idx on public.call_sessions (ends_at) where ended_at is null;
alter table public.call_sessions enable row level security;
drop policy if exists call_sessions_read on public.call_sessions;
create policy call_sessions_read on public.call_sessions for select
  using (public.is_member(conversation_id) or (select public.is_admin()));
revoke insert, update, delete on public.call_sessions from anon, authenticated;

-- Opens (once) the session of a consultation call and returns it. Service only.
create or replace function public.start_call_session(conv uuid, minutes int)
returns table (ends_at timestamptz, ended_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare oid uuid;
begin
  select o.id into oid from public.orders o where o.conversation_id = conv limit 1;
  if oid is null then raise exception 'order not found'; end if;
  insert into public.call_sessions (order_id, conversation_id, ends_at)
  values (oid, conv, now() + make_interval(mins => greatest(coalesce(minutes, 15), 1)))
  on conflict (order_id) do nothing;
  return query select s.ends_at, s.ended_at from public.call_sessions s where s.order_id = oid;
end $$;
revoke execute on function public.start_call_session(uuid, int) from public, anon, authenticated;
grant execute on function public.start_call_session(uuid, int) to service_role;

create or replace function public.end_overdue_calls() returns void
language plpgsql security definer set search_path = public as $$
declare url text; key text;
begin
  if not exists (select 1 from public.call_sessions where ended_at is null and ends_at < now()) then return; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';
  if url is null or key is null then return; end if;
  perform net.http_post(
    url := url || '/functions/v1/calls',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
    body := jsonb_build_object('action', 'end_overdue'));
end $$;
revoke execute on function public.end_overdue_calls() from public, anon, authenticated;

select cron.schedule('tafseer-end-overdue-calls', '* * * * *', $$select public.end_overdue_calls()$$);
