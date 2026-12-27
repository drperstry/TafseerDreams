-- Booked-call reminder: the dreamer and the interpreter each get one notification
-- shortly before a booked call, so fewer paid calls are missed. Pure SQL, run by
-- pg_cron; the push goes out through the existing notifications_push trigger.

-- The slot time the two sides were already reminded about. Moving the booking to
-- another time sends a new reminder (same idea as deadline_reminded_for).
alter table public.orders add column if not exists call_reminded_for timestamptz;

create index if not exists call_slots_booked_idx on public.call_slots (starts_at) where order_id is not null;

-- The job runs every 10 minutes, so the reminder arrives 20 to 30 minutes before the call.
create or replace function public.remind_booked_calls() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.feature_enabled('voice_calls') then return 0; end if;
  with due as (
    update public.orders o set call_reminded_for = s.starts_at
      from public.call_slots s
     where s.order_id = o.id
       and s.starts_at > now() and s.starts_at <= now() + interval '30 minutes'
       and o.status in ('paid', 'in_progress')
       and o.call_reminded_for is distinct from s.starts_at
       and not public.blocked_between(o.user_id, o.mofaser_id)
    returning o.id, o.user_id, o.mofaser_id, o.conversation_id
  )
  insert into public.notifications (user_id, title, body, data)
  select p.uid, 'اقترب موعد المكالمة', 'تبدأ مكالمتك المحجوزة خلال أقل من نصف ساعة. افتح المحادثة لتكون جاهزًا',
         jsonb_build_object('type', 'order', 'order_id', due.id, 'conversation_id', due.conversation_id)
    from due cross join lateral (values (due.user_id), (due.mofaser_id)) as p (uid);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.remind_booked_calls() from public, anon, authenticated;

select cron.schedule('tafseer-call-reminders', '3-59/10 * * * *', $$select public.remind_booked_calls()$$);

-- English text for the new notification (see notifications_localize).
create or replace function public.call_reminder_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Your call is coming up';
    new.body := 'Your booked call starts in less than half an hour. Open the chat to be ready.';
  end if;
  return new;
end $$;
revoke execute on function public.call_reminder_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_call_reminder_en on public.notifications;
create trigger notifications_call_reminder_en before insert on public.notifications
  for each row when (new.title = 'اقترب موعد المكالمة')
  execute function public.call_reminder_notification_en();
