-- New call times: a dreamer whose paid call has no booked time, and who had no open
-- time left to choose (e.g. the interpreter released the booked one), is notified once
-- when the interpreter adds times. Pure SQL, run by pg_cron, so adding several times
-- sends one notification; the push goes out through the notifications_push trigger.

-- Only counts while it is newer than booking_reminded_at: release_call_slot sets that
-- one again, so each released time allows one more notification.
alter table public.orders add column if not exists new_times_notified_at timestamptz;

-- Keeps the job cheap: only open calls that wait for new times.
create index if not exists orders_new_call_times_idx on public.orders (mofaser_id)
  where service_kind = 'voice_call' and status in ('paid', 'in_progress') and booking_reminded_at is not null
    and (new_times_notified_at is null or new_times_notified_at < booking_reminded_at);

-- Orders that were never reminded are left to remind_unbooked_calls. "Bookable" is the
-- same rule as in book_call_slot (more than 15 minutes ahead).
create or replace function public.notify_new_call_times() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.feature_enabled('voice_calls') then return 0; end if;
  with due as (
    update public.orders o set new_times_notified_at = now()
     where o.service_kind = 'voice_call' and o.status in ('paid', 'in_progress')
       and o.booking_reminded_at is not null
       and (o.new_times_notified_at is null or o.new_times_notified_at < o.booking_reminded_at)
       and not exists (select 1 from public.call_slots b where b.order_id = o.id)
       and not exists (select 1 from public.call_sessions c where c.order_id = o.id) -- called without booking
       and exists (select 1 from public.call_slots s
                    where s.mofaser_id = o.mofaser_id and s.order_id is null
                      and s.starts_at > now() + interval '15 minutes'
                      and s.created_at > o.booking_reminded_at)
       -- A time from before the last notification is still open: the dreamer knows already
       and not exists (select 1 from public.call_slots s
                        where s.mofaser_id = o.mofaser_id and s.order_id is null
                          and s.starts_at > now() + interval '15 minutes'
                          and s.created_at <= o.booking_reminded_at)
       and (o.due_at is null or o.due_at > now()) -- not about to be refunded
       and not public.blocked_between(o.user_id, o.mofaser_id)
    returning o.id, o.user_id, o.conversation_id
  )
  insert into public.notifications (user_id, title, body, data)
  select due.user_id, 'مواعيد جديدة لمكالمتك', 'أضاف المفسر مواعيد جديدة، ومكالمتك المدفوعة بلا موعد محجوز. افتح المحادثة واختر الموعد المناسب',
         jsonb_build_object('type', 'order', 'order_id', due.id, 'conversation_id', due.conversation_id)
    from due;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.notify_new_call_times() from public, anon, authenticated;

select cron.schedule('tafseer-new-call-times', '13,28,43,58 * * * *', $$select public.notify_new_call_times()$$);

-- English text for the new notification (see notifications_localize).
create or replace function public.new_call_times_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'New times for your call';
    new.body := 'The interpreter added new times, and your paid call has none booked. Open the chat to choose one.';
  end if;
  return new;
end $$;
revoke execute on function public.new_call_times_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_new_call_times_en on public.notifications;
create trigger notifications_new_call_times_en before insert on public.notifications
  for each row when (new.title = 'مواعيد جديدة لمكالمتك')
  execute function public.new_call_times_notification_en();
