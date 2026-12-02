-- Reassign offer only for orders that really missed their deadline.
-- 20261201000023_speed_tiers.sql fired it on every refund_pending -> refunded change,
-- but an admin refund whose first provider call failed also goes through
-- refund_pending (refunds.ts re-queues it), and the dreamer was then told the answer
-- "did not arrive in time". The SLA refund (housekeeping) only queues orders whose
-- due_at has passed, so that is the condition here.
create or replace function public.offer_reassign_on_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.due_at is null or new.due_at > now() then return new; end if;
  insert into public.notifications (user_id, title, body, data)
  values (new.user_id, 'أرسل رؤياك لمفسر آخر', 'لم يصلك الرد في الوقت المحدد. يمكنك إرسال الرؤيا نفسها لمفسر آخر',
          jsonb_build_object('type', 'reassign', 'order_id', new.id));
  return new;
end $$;
revoke execute on function public.offer_reassign_on_refund() from public, anon, authenticated;
