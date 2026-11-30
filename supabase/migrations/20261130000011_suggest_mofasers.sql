-- Interpreter matching: one RPC ranks available interpreters by rating
-- (Bayesian, so 1 review of 5★ does not beat 200 reviews of 4.8★), recent
-- response time and experience. Computed in SQL on demand, no extra tables.
create or replace function public.suggest_mofasers(lim int default 3)
returns table (id uuid, score numeric, response_minutes int)
language sql stable security definer set search_path = public as $$
  with resp as (
    select o.mofaser_id,
           avg(extract(epoch from (o.first_response_at - coalesce(o.paid_at, o.created_at))) / 60)::int as minutes
      from orders o
     where o.first_response_at is not null and o.created_at > now() - interval '90 days'
     group by o.mofaser_id
  )
  select p.id,
         round(
           0.6 * ((p.rating_avg * p.rating_count + 4.0 * 5) / (p.rating_count + 5)) / 5
         + 0.3 * coalesce(1.0 / (1 + greatest(r.minutes, 0) / 60.0), 0.3)
         + 0.1 * least(coalesce(p.years_experience, 0), 20) / 20.0, 4) as score,
         r.minutes as response_minutes
    from profiles p
    left join resp r on r.mofaser_id = p.id
   where p.role = 'mofaser' and p.is_available and not p.is_suspended
     and exists (select 1 from services s where s.mofaser_id = p.id and s.active)
     and p.id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
   order by score desc, p.completed_orders desc
   limit least(greatest(coalesce(lim, 3), 1), 10);
$$;
grant execute on function public.suggest_mofasers(int) to authenticated, anon;
