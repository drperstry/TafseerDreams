-- Reply-deadline reminder: the interpreter gets one notification shortly before an
-- open order's due_at, so fewer orders end in an automatic SLA refund. Pure SQL, run
-- by pg_cron; the push itself goes out through the existing notifications_push trigger.

-- The due_at the interpreter was already reminded about. Comparing it with due_at
-- (instead of a yes/no flag) sends a new reminder after an admin extends the deadline.
alter table public.orders add column if not exists deadline_reminded_for timestamptz;

-- Reminds 2 hours before the deadline, or at half time for shorter answer times
-- (a 1-hour tier: 30 minutes before). Uses orders_due_idx.
create or replace function public.remind_order_deadlines() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with due as (
    update public.orders set deadline_reminded_for = due_at
     where status in ('paid', 'in_progress')
       and due_at > now() and due_at <= now() + interval '2 hours'
       and due_at <= now() + (due_at - coalesce(paid_at, created_at)) / 2
       and deadline_reminded_for is distinct from due_at
    returning id, mofaser_id, conversation_id
  )
  insert into public.notifications (user_id, title, body, data)
  select mofaser_id, 'اقترب موعد الرد', 'لديك طلب تنتهي مهلته قريبًا. أكمله قبل الموعد حتى لا يُلغى',
         jsonb_build_object('type', 'order', 'order_id', id, 'conversation_id', conversation_id)
    from due;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.remind_order_deadlines() from public, anon, authenticated;

select cron.schedule('tafseer-deadline-reminders', '5,20,35,50 * * * *', $$select public.remind_order_deadlines()$$);

-- English text for the new notification (see notifications_localize).
create or replace function public.deadline_reminder_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Reply deadline is close';
    new.body := 'One of your requests is due soon. Complete it before the deadline so it is not cancelled.';
  end if;
  return new;
end $$;
revoke execute on function public.deadline_reminder_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_deadline_en on public.notifications;
create trigger notifications_deadline_en before insert on public.notifications
  for each row when (new.title = 'اقترب موعد الرد')
  execute function public.deadline_reminder_notification_en();
