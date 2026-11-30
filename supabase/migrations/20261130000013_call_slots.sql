-- Scheduled call slots: interpreters publish times they are free for a live
-- call; a dreamer with a paid voice_call order books one (pure SQL, no Edge
-- Function). Booking again moves the order to the new slot.
create table public.call_slots (
  id uuid primary key default gen_random_uuid(),
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  order_id uuid unique references public.orders (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (mofaser_id, starts_at)
);
create index call_slots_open_idx on public.call_slots (mofaser_id, starts_at) where order_id is null;

alter table public.call_slots enable row level security;
-- Open future slots are public; booked ones only for the interpreter, the dreamer and admins.
create policy call_slots_read on public.call_slots for select using (
  (order_id is null and starts_at > now())
  or mofaser_id = auth.uid()
  or public.is_admin()
  or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
);
create policy call_slots_insert on public.call_slots for insert with check (
  mofaser_id = auth.uid() and order_id is null
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'mofaser')
);
-- Interpreters may withdraw only slots nobody has booked. Booking goes through book_call_slot().
create policy call_slots_delete on public.call_slots for delete using (mofaser_id = auth.uid() and order_id is null);

create or replace function public.before_call_slot_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  perform public.require_feature('voice_calls');
  if new.starts_at <= now() then raise exception 'slot must be in the future'; end if;
  if new.starts_at > now() + interval '60 days' then raise exception 'slot too far ahead'; end if;
  if (select count(*) from public.call_slots where mofaser_id = new.mofaser_id and starts_at > now()) >= 100 then
    raise exception 'too many open slots';
  end if;
  return new;
end $$;
create trigger call_slots_before_insert before insert on public.call_slots
  for each row execute function public.before_call_slot_insert();

create or replace function public.book_call_slot(oid uuid, sid uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  at timestamptz;
begin
  perform public.require_feature('voice_calls');
  select * into o from public.orders where id = oid and user_id = auth.uid() for update;
  if not found or o.service_kind <> 'voice_call' or o.status not in ('paid', 'in_progress') then
    raise exception 'this order cannot book a call';
  end if;
  update public.call_slots set order_id = null where order_id = oid;
  update public.call_slots set order_id = oid
   where id = sid and mofaser_id = o.mofaser_id and order_id is null and starts_at > now() + interval '15 minutes'
  returning starts_at into at;
  if at is null then raise exception 'slot not available'; end if;
  insert into public.notifications (user_id, title, body, data)
  values (o.mofaser_id, 'تم حجز موعد مكالمة', to_char(at at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'),
          jsonb_build_object('type', 'order', 'order_id', oid, 'conversation_id', o.conversation_id));
  return at;
end $$;
revoke execute on function public.book_call_slot(uuid, uuid) from public, anon;
grant execute on function public.book_call_slot(uuid, uuid) to authenticated;
