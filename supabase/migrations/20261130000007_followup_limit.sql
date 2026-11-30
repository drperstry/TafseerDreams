-- Follow-up limit per order: after the mofaser marks the order answered, the
-- dreamer may send at most services.max_followups messages in that consultation.
-- Enforced in SQL (one trigger, no Edge Function).
alter table public.orders add column if not exists followups_used int not null default 0;

create or replace function public.enforce_followup_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare o record;
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' or new.kind = 'system' then return new; end if;
  select ord.id, ord.followups_used, s.max_followups into o
    from public.orders ord join public.services s on s.id = ord.service_id
   where ord.conversation_id = new.conversation_id and ord.user_id = auth.uid()
     and ord.status in ('answered', 'completed')
   for update of ord;
  if not found then return new; end if;
  if o.followups_used >= o.max_followups then
    raise exception 'followup_limit_reached' using errcode = 'P0001';
  end if;
  update public.orders set followups_used = followups_used + 1 where id = o.id;
  return new;
end $$;

create trigger messages_followup_limit before insert on public.messages
  for each row execute function public.enforce_followup_limit();
