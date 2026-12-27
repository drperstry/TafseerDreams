-- An interpreter who cannot make a booked call can release its time. The time is
-- removed (the interpreter is not free then), the order's deadline is set again and
-- the dreamer is asked to choose another time. Unbooked times are still deleted
-- directly (call_slots_delete policy).
create or replace function public.release_call_slot(sid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  oid uuid;
  at timestamptz;
  base timestamptz;
begin
  select order_id into oid from public.call_slots where id = sid and mofaser_id = auth.uid();
  if oid is null then raise exception 'this time is not booked'; end if;
  -- Same lock order as book_call_slot (order first, then its slot).
  select * into o from public.orders where id = oid for update;
  if o.status not in ('paid', 'in_progress') then raise exception 'this order is closed'; end if;
  -- Not after both sides joined early: the paid minutes are already in use.
  if exists (select 1 from public.call_sessions where order_id = oid and ends_at is not null) then
    raise exception 'this call already took place';
  end if;
  -- Only before the call: a missed call must not get a new deadline. The dreamer may
  -- also have moved the booking while we waited for the lock.
  delete from public.call_slots
   where id = sid and mofaser_id = auth.uid() and order_id = oid and starts_at > now()
  returning starts_at into at;
  if at is null then raise exception 'this time can no longer be released'; end if;

  -- Back to the deadline before the booking (see book_call_slot), but with at least a
  -- day for the dreamer to choose again, so the order is not refunded right away.
  base := case when o.due_before_call is not null and o.due_at = public.call_due_at(at, o.call_minutes)
               then o.due_before_call else o.due_at end;
  update public.orders
     set due_at = case when base is null then null else greatest(base, now() + interval '24 hours') end,
         due_before_call = null,
         booking_reminded_at = now() -- the notification below already asks for a new time
   where id = oid;

  insert into public.notifications (user_id, title, body, data)
  values (o.user_id, 'اختر موعدًا آخر لمكالمتك',
          'اعتذر المفسر عن موعد ' || to_char(at at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') || '. افتح المحادثة واختر موعدًا آخر',
          jsonb_build_object('type', 'order', 'order_id', oid, 'conversation_id', o.conversation_id));
end $$;
revoke execute on function public.release_call_slot(uuid) from public, anon;
grant execute on function public.release_call_slot(uuid) to authenticated;

-- English text for the new notification (see notifications_localize).
create or replace function public.call_released_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Choose another call time';
    new.body := 'The interpreter cannot make the call on ' || substring(new.body from '\d{4}-\d{2}-\d{2} \d{2}:\d{2}')
      || '. Open the chat to choose another time.';
  end if;
  return new;
end $$;
revoke execute on function public.call_released_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_call_released_en on public.notifications;
create trigger notifications_call_released_en before insert on public.notifications
  for each row when (new.title = 'اختر موعدًا آخر لمكالمتك')
  execute function public.call_released_notification_en();
