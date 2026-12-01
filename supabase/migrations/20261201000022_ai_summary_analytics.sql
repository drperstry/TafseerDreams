-- A. Optional AI pre-summary of the dream for the interpreter (opt-in by the dreamer).
-- B. Read-only admin analytics in one RPC call.

-- ---------------------------------------------------------------------------
-- A. AI summary
-- ---------------------------------------------------------------------------
-- Off by default: it needs the ANTHROPIC_API_KEY secret on the Edge Functions.
alter table public.app_settings add column if not exists feature_ai_summary boolean not null default false;

-- ai_summary_opt_in is set only by the payments Edge Function (service role) at
-- request time; clients have no insert/update policy on orders.
-- Privacy decision: orders_read lets the dreamer read their own row, so the
-- dreamer can technically read the summary of their own dream. That is
-- accepted (it is their own text, summarised at their request); no one else
-- besides the interpreter and admins can read it. The app shows it only to the
-- interpreter.
alter table public.orders
  add column if not exists ai_summary_opt_in boolean not null default false,
  add column if not exists ai_summary text check (ai_summary is null or length(ai_summary) <= 4000),
  add column if not exists ai_summary_at timestamptz;

-- When an opted-in order becomes paid (and the switch is on), wake the
-- ai-summary Edge Function once with the order id. No polling, no cron.
create or replace function public.request_ai_summary() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; key text;
begin
  if not public.feature_enabled('ai_summary') then return null; end if;
  select decrypted_secret into base from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';
  if base is null or key is null then return null; end if;
  perform net.http_post(
    url := base || '/functions/v1/ai-summary',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
    body := jsonb_build_object('order_id', new.id));
  return null;
end $$;
revoke execute on function public.request_ai_summary() from public, anon, authenticated;

drop trigger if exists orders_ai_summary on public.orders;
create trigger orders_ai_summary after update of status on public.orders
  for each row when (new.status = 'paid' and old.status is distinct from 'paid'
                     and new.ai_summary_opt_in and new.ai_summary is null)
  execute function public.request_ai_summary();

-- ---------------------------------------------------------------------------
-- B. Admin analytics
-- ---------------------------------------------------------------------------
-- Period scans by order date (also used by the daily series).
create index if not exists orders_created_idx on public.orders (created_at);

-- Totals + a daily series for the last `days` Makkah days (today included).
-- Money is in the platform currency (app_settings.currency), in cents.
--   gmv_cents         price of every order in the period that was paid (incl. later refunded)
--   refunds_*         orders in the period that ended refunded (paid ones only)
--   revenue_cents     gmv - refunds (net money kept by the platform + interpreters)
--   commission_cents  platform commission on paid, not refunded orders
--   series            per day: paid orders and their gross price
create or replace function public.admin_analytics(days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  n int := least(greatest(coalesce(days, 30), 1), 366);
  since timestamptz := public.makkah_day_start() - make_interval(days => n - 1);
  res jsonb;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;

  with o as (
    select status, price_cents, commission_cents, paid_at, first_response_at, created_at, mofaser_id,
           (created_at at time zone 'Asia/Riyadh')::date as day
      from public.orders
     where created_at >= since
  ),
  totals as (
    select count(*) as orders,
           count(*) filter (where paid_at is not null) as paid_orders,
           coalesce(sum(price_cents) filter (where paid_at is not null), 0) as gmv,
           count(*) filter (where status = 'refunded' and paid_at is not null and price_cents > 0) as refunds,
           coalesce(sum(price_cents) filter (where status = 'refunded' and paid_at is not null), 0) as refunds_cents,
           coalesce(sum(commission_cents) filter (where paid_at is not null and status not in ('refunded', 'refund_pending')), 0) as commission,
           count(distinct mofaser_id) filter (where paid_at is not null) as active_mofasers,
           round((avg(extract(epoch from (first_response_at - coalesce(paid_at, created_at))) / 60)
                  filter (where first_response_at is not null))::numeric, 0) as avg_first_response
      from o
  ),
  by_status as (
    select coalesce(jsonb_object_agg(status, c), '{}'::jsonb) as j
      from (select status, count(*) as c from o group by status) s
  ),
  series as (
    select coalesce(jsonb_agg(jsonb_build_object('date', d.day, 'orders', coalesce(x.orders, 0), 'revenue_cents', coalesce(x.revenue, 0))
                              order by d.day), '[]'::jsonb) as j
      from (select (public.makkah_day_start() at time zone 'Asia/Riyadh')::date - g as day
              from generate_series(0, n - 1) g) d
      left join (select day, count(*) as orders, sum(price_cents) as revenue
                   from o where paid_at is not null group by day) x on x.day = d.day
  )
  select jsonb_build_object(
    'days', n,
    'since', since,
    'currency', (select currency from public.app_settings where id = 1),
    'orders', t.orders,
    'paid_orders', t.paid_orders,
    'orders_by_status', bs.j,
    'gmv_cents', t.gmv,
    'revenue_cents', t.gmv - t.refunds_cents,
    'commission_cents', t.commission,
    'refunds_count', t.refunds,
    'refunds_cents', t.refunds_cents,
    'new_users', (select count(*) from public.profiles p where p.created_at >= since),
    'new_mofasers', (select count(*) from public.mofaser_applications a where a.status = 'approved' and a.reviewed_at >= since),
    'active_mofasers', t.active_mofasers,
    'avg_first_response_minutes', t.avg_first_response,
    'complaints_open', (select count(*) from public.complaints c where c.status in ('open', 'in_review')),
    'complaints_overdue', (select count(*) from public.complaints c where c.status in ('open', 'in_review') and c.escalated_at is not null),
    'series', s.j)
    into res
    from totals t, by_status bs, series s;
  return res;
end $$;
revoke execute on function public.admin_analytics(int) from public, anon;
grant execute on function public.admin_analytics(int) to authenticated;
