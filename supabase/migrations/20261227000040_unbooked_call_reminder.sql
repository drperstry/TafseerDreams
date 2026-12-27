-- Unbooked-call reminder: the dreamer gets one notification when a paid call still
-- has no booked time and the interpreter has open times. Pure SQL, run by pg_cron;
-- the push goes out through the existing notifications_push trigger.

-- Set once, so an order is never reminded twice.
alter table public.orders add column if not exists booking_reminded_at timestamptz;

-- Keeps the job cheap: only open calls that were not reminded yet.
create index if not exists orders_unbooked_call_idx on public.orders (paid_at)
  where service_kind = 'voice_call' and status in ('paid', 'in_progress') and booking_reminded_at is null;

-- Waits one hour after payment. Counts only times the dreamer can still book (more
-- than 15 minutes ahead, see book_call_slot) that come before the order's deadline.
-- If there are none yet, the order is checked again on the next run.
create or replace function public.remind_unbooked_calls() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.feature_enabled('voice_calls') then return 0; end if;
  with due as (
    update public.orders o set booking_reminded_at = now()
     where o.service_kind = 'voice_call' and o.status in ('paid', 'in_progress')
       and o.booking_reminded_at is null
       and o.paid_at <= now() - interval '1 hour'
       and not exists (select 1 from public.call_slots b where b.order_id = o.id)
       and not exists (select 1 from public.call_sessions c where c.order_id = o.id) -- called without booking
       and exists (select 1 from public.call_slots s
                    where s.mofaser_id = o.mofaser_id and s.order_id is null
                      and s.starts_at > now() + interval '15 minutes'
                      and (o.due_at is null or s.starts_at < o.due_at))
       and not public.blocked_between(o.user_id, o.mofaser_id)
    returning o.id, o.user_id, o.conversation_id
  )
  insert into public.notifications (user_id, title, body, data)
  select due.user_id, 'احجز موعد مكالمتك', 'لم تحجز موعدًا لمكالمتك المدفوعة بعد، ولدى المفسر مواعيد متاحة. افتح المحادثة واختر الموعد المناسب',
         jsonb_build_object('type', 'order', 'order_id', due.id, 'conversation_id', due.conversation_id)
    from due;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.remind_unbooked_calls() from public, anon, authenticated;

select cron.schedule('tafseer-unbooked-call-reminders', '11,41 * * * *', $$select public.remind_unbooked_calls()$$);

-- English text for the new notification (see notifications_localize).
create or replace function public.unbooked_call_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Book your call time';
    new.body := 'Your paid call has no booked time yet, and the interpreter has open times. Open the chat to choose one.';
  end if;
  return new;
end $$;
revoke execute on function public.unbooked_call_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_unbooked_call_en on public.notifications;
create trigger notifications_unbooked_call_en before insert on public.notifications
  for each row when (new.title = 'احجز موعد مكالمتك')
  execute function public.unbooked_call_notification_en();
