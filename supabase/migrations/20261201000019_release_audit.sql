-- Release audit (security, money, performance). Each block fixes one finding.

-- 1. Complaints: WhatsApp replies are routed by phone number, so a complaint may
--    only use the caller's own verified phone. Before, anyone could attach a
--    stranger's number and read that person's WhatsApp replies (and spam them).
create or replace function public.open_complaint(category text, subject text, details text,
                                                 order_id uuid default null, whatsapp text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; num bigint; phone text;
begin
  perform public.require_feature('complaints');
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if length(trim(coalesce(subject, ''))) = 0 or length(trim(coalesce(details, ''))) < 5 then
    raise exception 'subject and details required';
  end if;
  if (select count(*) from public.complaints c where c.user_id = auth.uid() and c.status in ('open', 'in_review')) >= 5 then
    raise exception 'too many open complaints';
  end if;
  if order_id is not null and not exists (
    select 1 from public.orders o where o.id = open_complaint.order_id and (o.user_id = auth.uid() or o.mofaser_id = auth.uid())) then
    raise exception 'order not found';
  end if;
  phone := public.my_phone();
  if nullif(trim(coalesce(whatsapp, '')), '') is not null
     and public.normalize_phone(whatsapp) is distinct from phone then
    raise exception 'whatsapp_not_verified' using errcode = 'P0001';
  end if;
  insert into public.complaints (user_id, order_id, category, subject, whatsapp_phone)
  values (auth.uid(), open_complaint.order_id, coalesce(open_complaint.category, 'other'), left(trim(subject), 160), phone)
  returning id, number into cid, num;
  insert into public.complaint_messages (complaint_id, sender, author_id, body)
  values (cid, 'user', auth.uid(), left(trim(details), 4000));
  insert into public.complaint_messages (complaint_id, sender, body)
  values (cid, 'system', format('تم استلام شكواك رقم #%s وسنرد عليك في أقرب وقت. يمكنك الرد هنا أو عبر واتساب.', num));
  perform public.notify_admins(format('📮 شكوى جديدة #%s', num), left(trim(subject), 140),
                               jsonb_build_object('type', 'complaint', 'complaint_id', cid));
  return cid;
end $$;

-- 2. Anonymous orders stay anonymous to the interpreter in SQL, not only in the UI:
--    chat list, message push titles and direct profile reads.
create or replace function public.anonymous_to(viewer uuid, dreamer uuid, conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from orders o where o.conversation_id = conv and o.is_anonymous
                    and o.mofaser_id = viewer and o.user_id = dreamer);
$$;
revoke execute on function public.anonymous_to(uuid, uuid, uuid) from public, anon;
grant execute on function public.anonymous_to(uuid, uuid, uuid) to authenticated;

create or replace function public.my_conversations()
returns table (id uuid, kind public.conversation_kind, subject text, is_open boolean, last_message_at timestamptz,
               last_message_preview text, unread bigint, other_name text, other_avatar text, other_id uuid, order_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.subject, c.is_open, c.last_message_at, c.last_message_preview,
         (select count(*) from messages m where m.conversation_id = c.id and m.created_at > me.last_read_at and m.sender_id is distinct from auth.uid()),
         case when anon.hidden then null else o.display_name end,
         case when anon.hidden then null else o.avatar_url end,
         case when anon.hidden then null else o.id end,
         (select ord.id from orders ord where ord.conversation_id = c.id limit 1)
    from conversation_members me
    join conversations c on c.id = me.conversation_id
    left join lateral (
      select p.* from conversation_members cm join profiles p on p.id = cm.user_id
       where cm.conversation_id = c.id and cm.user_id <> auth.uid()
       order by (p.role = 'admin') limit 1) o on true
    cross join lateral (select public.anonymous_to(auth.uid(), o.id, c.id) as hidden) anon
   where me.user_id = auth.uid()
   order by c.last_message_at desc
   limit 200;
$$;

create or replace function public.notify_new_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare sender_name text;
begin
  if new.kind = 'system' then return null; end if;
  select display_name into sender_name from public.profiles where id = new.sender_id;
  insert into public.notifications (user_id, title, body, data)
  select cm.user_id,
         case when public.anonymous_to(cm.user_id, new.sender_id, new.conversation_id) then 'رسالة جديدة'
              else coalesce(sender_name, 'رسالة جديدة') end,
         case new.kind when 'voice' then '🎤 رسالة صوتية' else left(new.body, 140) end,
         jsonb_build_object('type', 'message', 'conversation_id', new.conversation_id)
    from public.conversation_members cm
   where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id and not cm.muted;
  return null;
end $$;

-- Also: auth.uid()/is_admin() evaluated once per query instead of per row.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (
  role in ('mofaser', 'admin') or id = (select auth.uid()) or (select public.is_admin())
  or exists (select 1 from conversation_members a join conversation_members b on a.conversation_id = b.conversation_id
              where a.user_id = (select auth.uid()) and b.user_id = profiles.id
                and not public.anonymous_to(a.user_id, b.user_id, a.conversation_id)));

-- 3. Avatars: no uploads (owner decision), so users can't point avatar_url at
--    arbitrary external images (tracking pixels, unreviewed pictures).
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
     or new.profile_views is distinct from old.profile_views
     or new.avg_response_minutes is distinct from old.avg_response_minutes
     or (new.avatar_url is distinct from old.avatar_url and new.avatar_url is not null) then
    raise exception 'not allowed to change protected profile fields';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- 4. SLA: one "hi" from the interpreter moved the order to in_progress and
--    stopped the refund clock forever. In-progress orders not answered 48h
--    after the deadline are refunded too.
create or replace function public.housekeeping() returns void
language plpgsql security definer set search_path = public as $$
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
      or (status = 'in_progress' and due_at < now() - interval '48 hours');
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

-- 5. Bundles: the size is fixed when the bundle is bought. Before, the
--    interpreter could change services.bundle_size before answering and the
--    dreamer got fewer credits than they paid for.
alter table public.orders add column if not exists bundle_size int;

create or replace function public.redeem_bundle_credit() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if new.payment_method is distinct from 'credit' then
    select bundle_size into new.bundle_size from public.services where id = new.service_id;
    if new.bundle_size > 1 then
      perform public.require_feature('bundles');  -- buying a bundle is behind the switch too
    end if;
    return new;
  end if;
  new.bundle_size := null;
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

create or replace function public.bundle_on_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status = old.status then return new; end if;

  if new.status in ('answered', 'completed') and old.status not in ('answered', 'completed')
     and new.payment_method in ('apple_pay', 'google_pay', 'card', 'bank_transfer') then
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
    -- 6. A refunded/cancelled call order gives its future call slot back.
    update public.call_slots set order_id = null where order_id = new.id and starts_at > now();
  end if;
  return new;
end $$;

-- 7. Daily free quota: cancelled/expired free orders don't use up the cap.
create or replace function public.free_orders_today(mofaser uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.orders
   where mofaser_id = mofaser and payment_method = 'free' and created_at >= public.makkah_day_start()
     and status not in ('cancelled', 'expired');
$$;
revoke execute on function public.free_orders_today(uuid) from public, anon, authenticated;

-- 8. Matching: read the nightly response time instead of aggregating 90 days of
--    orders on every (anonymous) call.
create or replace function public.suggest_mofasers(lim int default 3)
returns table (id uuid, score numeric, response_minutes int)
language sql stable security definer set search_path = public as $$
  select p.id,
         round(
           0.6 * ((p.rating_avg * p.rating_count + 4.0 * 5) / (p.rating_count + 5)) / 5
         + 0.3 * coalesce(1.0 / (1 + greatest(p.avg_response_minutes, 0) / 60.0), 0.3)
         + 0.1 * least(coalesce(p.years_experience, 0), 20) / 20.0, 4) as score,
         p.avg_response_minutes as response_minutes
    from profiles p
   where p.role = 'mofaser' and p.is_available and not p.is_suspended
     and exists (select 1 from services s where s.mofaser_id = p.id and s.active)
     and p.id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
   order by score desc, p.completed_orders desc
   limit least(greatest(coalesce(lim, 3), 1), 10);
$$;
grant execute on function public.suggest_mofasers(int) to authenticated, anon;

-- 9. Push tokens: a device token moves to whoever signs in on that device.
--    (Plain upsert failed under RLS when the token still belonged to the
--    previous user, so they kept getting the new user's pushes.)
create or replace function public.claim_push_token(tok text, plat text default null) returns void
language sql security definer set search_path = public as $$
  insert into public.push_tokens (token, user_id, platform, updated_at)
  select left(tok, 300), auth.uid(), left(plat, 20), now() where auth.uid() is not null and length(coalesce(tok, '')) > 0
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
$$;
revoke execute on function public.claim_push_token(text, text) from public, anon;
grant execute on function public.claim_push_token(text, text) to authenticated;

-- 10. English text for new system notifications (see notifications_localize).
create or replace function public.audit_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := case new.title
      when '⚠️ استرداد حوالة بنكية مطلوب' then '⚠️ Bank transfer refund needed'
      when '⚠️ دفعة لا تطابق الطلب' then '⚠️ Payment does not match order'
      else new.title end;
    new.body := case new.body
      when 'سنعيد لك قيمة الطلب كاملة بحوالة بنكية قريباً' then 'We will send the full amount back to you by bank transfer soon'
      when 'انتهت صلاحية الطلب قبل اكتمال الدفع، وأعدنا لك المبلغ كاملاً' then 'The order expired before the payment completed, so we refunded the full amount'
      else new.body end;
  end if;
  return new;
end $$;
create trigger notifications_audit_en before insert on public.notifications
  for each row when (new.title in ('⚠️ استرداد حوالة بنكية مطلوب', '⚠️ دفعة لا تطابق الطلب')
                     or new.body in ('سنعيد لك قيمة الطلب كاملة بحوالة بنكية قريباً',
                                     'انتهت صلاحية الطلب قبل اكتمال الدفع، وأعدنا لك المبلغ كاملاً'))
  execute function public.audit_notification_en();
revoke execute on function public.audit_notification_en() from public, anon, authenticated;

-- 11. Indexes on foreign keys used by deletes, RLS and joins.
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists ledger_order_idx on public.ledger_entries (order_id);
create index if not exists complaints_order_idx on public.complaints (order_id) where order_id is not null;
create index if not exists orders_service_idx on public.orders (service_id);
create index if not exists orders_bundle_credit_idx on public.orders (bundle_credit_id) where bundle_credit_id is not null;
create index if not exists profile_views_viewer_idx on public.profile_views (viewer_id);
create index if not exists story_favorites_user_idx on public.story_favorites (user_id);
create index if not exists story_reads_user_idx on public.story_reads (user_id);
create index if not exists reports_target_idx on public.reports (target_user_id) where target_user_id is not null;
