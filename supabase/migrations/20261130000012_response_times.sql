-- Nightly: store each interpreter's average first-response time (last 90 days)
-- in profiles.avg_response_minutes so profile pages read it with no extra query.
-- Pure SQL via pg_cron; no Edge Function call.
create or replace function public.refresh_response_times() returns void
language sql security definer set search_path = public as $$
  with resp as (
    select o.mofaser_id,
           greatest(avg(extract(epoch from (o.first_response_at - coalesce(o.paid_at, o.created_at))) / 60), 0)::int as minutes
      from orders o
     where o.first_response_at is not null and o.created_at > now() - interval '90 days'
     group by o.mofaser_id
  )
  update profiles p
     set avg_response_minutes = r.minutes
    from profiles p2
    left join resp r on r.mofaser_id = p2.id
   where p.id = p2.id and p2.role = 'mofaser'
     and p.avg_response_minutes is distinct from r.minutes;
$$;
revoke execute on function public.refresh_response_times() from public, anon, authenticated;

-- avg_response_minutes is server-computed: interpreters may not set it themselves.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' or public.is_admin() or pg_trigger_depth() > 1 then
    new.updated_at := now();
    return new;
  end if;
  if new.role is distinct from old.role
     or new.is_verified is distinct from old.is_verified
     or new.is_suspended is distinct from old.is_suspended
     or new.commission_override is distinct from old.commission_override
     or new.stripe_account_id is distinct from old.stripe_account_id
     or new.rating_avg is distinct from old.rating_avg
     or new.rating_count is distinct from old.rating_count
     or new.followers_count is distinct from old.followers_count
     or new.completed_orders is distinct from old.completed_orders
     or new.fulfilled_count is distinct from old.fulfilled_count
     or new.profile_views is distinct from old.profile_views
     or new.avg_response_minutes is distinct from old.avg_response_minutes then
    raise exception 'not allowed to change protected profile fields';
  end if;
  new.updated_at := now();
  return new;
end $$;

select cron.schedule('tafseer-response-times', '37 2 * * *', $$select public.refresh_response_times()$$);
