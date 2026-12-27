-- A call could be booked for a time after the order's deadline, so the order was
-- refunded automatically before the call. Booking now moves the deadline to cover
-- the call; the dreamer picks the time, so the longer wait is their choice.

-- The deadline before a booking moved it. Rescheduling starts from it again, so
-- moving a call to an earlier time also brings the deadline back.
alter table public.orders add column if not exists due_before_call timestamptz;

-- Deadline of an order with a booked call: the paid minutes plus 3 hours to write the
-- answer (the 2-hour deadline reminder then comes after the call, not during it).
create or replace function public.call_due_at(starts timestamptz, minutes integer) returns timestamptz
language sql stable set search_path = public as $$
  select starts + make_interval(mins => coalesce(minutes, 15)) + interval '3 hours'
$$;
revoke execute on function public.call_due_at(timestamptz, integer) from public, anon, authenticated;

create or replace function public.book_call_slot(oid uuid, sid uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  at timestamptz;
  old_at timestamptz;
  base timestamptz;
begin
  perform public.require_feature('voice_calls');
  select * into o from public.orders where id = oid and user_id = auth.uid() for update;
  if not found or o.service_kind <> 'voice_call' or o.status not in ('paid', 'in_progress') then
    raise exception 'this order cannot book a call';
  end if;
  select starts_at into old_at from public.call_slots where order_id = oid;
  update public.call_slots set order_id = null where order_id = oid;
  update public.call_slots set order_id = oid
   where id = sid and mofaser_id = o.mofaser_id and order_id is null and starts_at > now() + interval '15 minutes'
  returning starts_at into at;
  if at is null then raise exception 'slot not available'; end if;
  -- Go back to the original deadline only if the previous booking set the current one
  -- (an admin may have extended it since).
  base := case when o.due_before_call is not null and o.due_at = public.call_due_at(old_at, o.call_minutes)
               then o.due_before_call else o.due_at end;
  if base is not null then
    update public.orders set due_before_call = base, due_at = greatest(base, public.call_due_at(at, o.call_minutes))
     where id = oid;
  end if;
  insert into public.notifications (user_id, title, body, data)
  values (o.mofaser_id, 'تم حجز موعد مكالمة', to_char(at at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'),
          jsonb_build_object('type', 'order', 'order_id', oid, 'conversation_id', o.conversation_id));
  return at;
end $$;
revoke execute on function public.book_call_slot(uuid, uuid) from public, anon;
grant execute on function public.book_call_slot(uuid, uuid) to authenticated;

-- Calls that are already booked past their deadline.
update public.orders o set due_before_call = o.due_at, due_at = public.call_due_at(s.starts_at, o.call_minutes)
  from public.call_slots s
 where s.order_id = o.id and s.starts_at > now() and o.status in ('paid', 'in_progress')
   and o.due_at < public.call_due_at(s.starts_at, o.call_minutes);

-- Unbooked-call reminder (migration 40): any time the dreamer can book counts now,
-- also one after the current deadline.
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
                      and s.starts_at > now() + interval '15 minutes')
       and (o.due_at is null or o.due_at > now()) -- not about to be refunded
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
