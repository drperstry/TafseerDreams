-- Complaint SLA: complaints whose latest user message has had no admin reply
-- for 24h are escalated once (admins notified), plus a one-call stats RPC for
-- the admin complaints screen. Pure SQL, run hourly by pg_cron (no Edge Function).

alter table public.complaints add column if not exists escalated_at timestamptz;
create index if not exists complaints_active_idx on public.complaints (created_at)
  where status in ('open', 'in_review');

-- An admin reply clears the escalation.
create or replace function public.complaint_admin_reply_clears_escalation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.complaints set escalated_at = null where id = new.complaint_id and escalated_at is not null;
  return null;
end $$;
create trigger complaint_messages_admin_reply after insert on public.complaint_messages
  for each row when (new.sender = 'admin') execute function public.complaint_admin_reply_clears_escalation();

create or replace function public.escalate_stale_complaints() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select c.id, c.number, c.subject, lu.at as last_user
      from public.complaints c
      cross join lateral (select max(m.created_at) as at from public.complaint_messages m
                           where m.complaint_id = c.id and m.sender = 'user') lu
      cross join lateral (select max(m.created_at) as at from public.complaint_messages m
                           where m.complaint_id = c.id and m.sender = 'admin') la
     where c.status in ('open', 'in_review')
       and lu.at < now() - interval '24 hours'
       and lu.at > coalesce(la.at, '-infinity')
       and (c.escalated_at is null or c.escalated_at < lu.at)
     for update of c skip locked
  loop
    update public.complaints set escalated_at = now() where id = r.id;
    perform public.notify_admins(format('⏰ شكوى #%s بلا رد منذ 24 ساعة', r.number), left(r.subject, 140),
                                 jsonb_build_object('type', 'complaint', 'complaint_id', r.id, 'escalated', true));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.escalate_stale_complaints() from public, anon, authenticated;

select cron.schedule('tafseer-complaint-sla', '7 * * * *', $$select public.escalate_stale_complaints()$$);

-- Admin dashboard numbers in one call.
create or replace function public.complaint_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  select jsonb_build_object(
    'open',        count(*) filter (where status = 'open'),
    'in_review',   count(*) filter (where status = 'in_review'),
    'escalated',   count(*) filter (where status in ('open', 'in_review') and escalated_at is not null),
    'new_30d',     count(*) filter (where created_at > now() - interval '30 days'),
    'resolved_30d', count(*) filter (where status in ('resolved', 'rejected') and resolved_at > now() - interval '30 days'),
    'avg_first_reply_hours', (
      select round((avg(extract(epoch from fr.at - c2.created_at)) / 3600)::numeric, 1)
        from public.complaints c2
        cross join lateral (select min(m.created_at) as at from public.complaint_messages m
                             where m.complaint_id = c2.id and m.sender = 'admin') fr
       where c2.created_at > now() - interval '30 days' and fr.at is not null))
    into res
    from public.complaints;
  return res;
end $$;
revoke execute on function public.complaint_stats() from public, anon;
grant execute on function public.complaint_stats() to authenticated;
