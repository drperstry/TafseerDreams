-- Paid call minutes start when BOTH participants have joined, not when the first
-- person opens the call screen (a dreamer waiting 15 minutes for the interpreter
-- used to burn the whole call). The first token request creates a waiting session
-- (ends_at null); the first request by the other member starts the clock.
alter table public.call_sessions alter column ends_at drop not null;
alter table public.call_sessions add column if not exists first_user_id uuid references public.profiles (id) on delete set null;

drop function if exists public.start_call_session(uuid, int);
create or replace function public.start_call_session(conv uuid, minutes int, member uuid)
returns table (ends_at timestamptz, ended_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare oid uuid;
begin
  select o.id into oid from public.orders o where o.conversation_id = conv limit 1;
  if oid is null then raise exception 'order not found'; end if;
  insert into public.call_sessions (order_id, conversation_id, first_user_id, ends_at)
  values (oid, conv, member, null)
  on conflict (order_id) do nothing;
  -- The other participant arrives: the purchased minutes start now.
  update public.call_sessions s
     set started_at = now(), ends_at = now() + make_interval(mins => greatest(coalesce(minutes, 15), 1))
   where s.order_id = oid and s.ends_at is null and s.ended_at is null
     and s.first_user_id is distinct from member;
  return query select s.ends_at, s.ended_at from public.call_sessions s where s.order_id = oid;
end $$;
revoke execute on function public.start_call_session(uuid, int, uuid) from public, anon, authenticated;
grant execute on function public.start_call_session(uuid, int, uuid) to service_role;
