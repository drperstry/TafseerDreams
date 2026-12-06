-- Admin tools: audit trail, feature switches one at a time, request (order) search and
-- counts per status, and a few safe order actions. Every admin change is attributable.

-- 1. Audit log ---------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_created_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_target_idx on public.admin_audit_log (target_type, target_id);
alter table public.admin_audit_log enable row level security;
drop policy if exists admin_audit_read on public.admin_audit_log;
create policy admin_audit_read on public.admin_audit_log for select using ((select public.is_admin()));
revoke insert, update, delete on public.admin_audit_log from anon, authenticated;

create or replace function public.admin_audit(p_action text, p_type text, p_target text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_type, p_target, coalesce(p_details, '{}'::jsonb));
$$;
revoke execute on function public.admin_audit(text, text, text, jsonb) from public, anon, authenticated;

-- Settings changed by an admin (incl. feature switches): log which columns changed.
create or replace function public.audit_app_settings() returns trigger
language plpgsql security definer set search_path = public as $$
declare diff jsonb;
begin
  if not public.is_admin() then return new; end if;
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb) into diff
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
   where n.value is distinct from o.value and n.key <> 'updated_at';
  if diff <> '{}'::jsonb then perform public.admin_audit('settings.update', 'app_settings', '1', diff); end if;
  return new;
end $$;
revoke execute on function public.audit_app_settings() from public, anon, authenticated;
drop trigger if exists app_settings_audit on public.app_settings;
create trigger app_settings_audit after update on public.app_settings
  for each row execute function public.audit_app_settings();

-- Account changes by an admin (role, verification, suspension, commission).
create or replace function public.audit_profile_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare diff jsonb := '{}'::jsonb;
begin
  if not public.is_admin() or new.id = auth.uid() and new.role = old.role then return new; end if;
  if new.role is distinct from old.role then diff := diff || jsonb_build_object('role', jsonb_build_object('from', old.role, 'to', new.role)); end if;
  if new.is_verified is distinct from old.is_verified then diff := diff || jsonb_build_object('is_verified', new.is_verified); end if;
  if new.is_suspended is distinct from old.is_suspended then diff := diff || jsonb_build_object('is_suspended', new.is_suspended); end if;
  if new.commission_override is distinct from old.commission_override then
    diff := diff || jsonb_build_object('commission_override', jsonb_build_object('from', old.commission_override, 'to', new.commission_override));
  end if;
  if diff <> '{}'::jsonb then perform public.admin_audit('user.update', 'profile', new.id::text, diff); end if;
  return new;
end $$;
revoke execute on function public.audit_profile_admin() from public, anon, authenticated;
drop trigger if exists profiles_admin_audit on public.profiles;
create trigger profiles_admin_audit after update on public.profiles
  for each row execute function public.audit_profile_admin();

-- 2. Feature switches, one at a time (only existing boolean feature_* columns) --------
create or replace function public.admin_set_feature(flag text, enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if flag !~ '^[a-z_]{2,40}$' or not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'app_settings' and column_name = 'feature_' || flag and data_type = 'boolean') then
    raise exception 'unknown feature %', flag;
  end if;
  execute format('update public.app_settings set %I = $1, updated_at = now() where id = 1', 'feature_' || flag) using enabled;
end $$;
revoke execute on function public.admin_set_feature(text, boolean) from public, anon;
grant execute on function public.admin_set_feature(text, boolean) to authenticated;

-- 3. Requests: counts per status and search ------------------------------------
create or replace function public.admin_order_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) into r
    from (select status::text, count(*) n from public.orders group by status) s;
  return r || jsonb_build_object(
    'overdue', (select count(*) from public.orders where status in ('paid', 'in_progress') and due_at < now()),
    'bank_waiting', (select count(*) from public.orders where status = 'pending_payment' and payment_method = 'bank_transfer' and bank_submitted_at is not null),
    'total', (select count(*) from public.orders));
end $$;
revoke execute on function public.admin_order_counts() from public, anon;
grant execute on function public.admin_order_counts() to authenticated;

create or replace function public.admin_search_orders(statuses text[] default null, q text default null, overdue boolean default false,
                                                      lim int default 30, off int default 0, bank_waiting boolean default false)
returns table (id uuid, status text, created_at timestamptz, paid_at timestamptz, due_at timestamptz, answered_at timestamptz,
               price_cents int, currency text, payment_method text, service_kind text, tier_hours int,
               service_title text, dreamer_name text, interpreter_name text, conversation_id uuid,
               bank_submitted_at timestamptz, is_overdue boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  -- "#1a2b3c4d" (as the app shows an id) searches by id; LIKE wildcards in the term are literal.
  term text := nullif(ltrim(trim(coalesce(q, '')), '#'), '');
  pat text := replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_');
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  select o.id, o.status::text, o.created_at, o.paid_at, o.due_at, o.answered_at,
         o.price_cents, o.currency, o.payment_method, o.service_kind::text, o.tier_hours,
         s.title, du.display_name, mu.display_name, o.conversation_id, o.bank_submitted_at,
         (o.status in ('paid', 'in_progress') and o.due_at < now())
    from public.orders o
    left join public.services s on s.id = o.service_id
    left join public.profiles du on du.id = o.user_id
    left join public.profiles mu on mu.id = o.mofaser_id
   where (statuses is null or o.status::text = any (statuses))
     and (not coalesce(overdue, false) or (o.status in ('paid', 'in_progress') and o.due_at < now()))
     and (not coalesce(bank_waiting, false)
          or (o.status = 'pending_payment' and o.payment_method = 'bank_transfer' and o.bank_submitted_at is not null))
     and (term is null
          or o.id::text like lower(pat) || '%'
          or du.display_name ilike '%' || pat || '%'
          or mu.display_name ilike '%' || pat || '%'
          or s.title ilike '%' || pat || '%')
   order by o.created_at desc
   limit least(greatest(coalesce(lim, 30), 1), 100) offset greatest(coalesce(off, 0), 0);
end $$;
revoke execute on function public.admin_search_orders(text[], text, boolean, int, int, boolean) from public, anon;
grant execute on function public.admin_search_orders(text[], text, boolean, int, int, boolean) to authenticated;

-- 4. Safe order actions (money moves only through the payments function) -------
create or replace function public.admin_order_action(oid uuid, action text, hours int default null, note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select * into o from public.orders where id = oid for update;
  if not found then raise exception 'order not found'; end if;

  if action = 'extend_deadline' then
    if o.status not in ('paid', 'in_progress') then raise exception 'order is not waiting for an answer'; end if;
    if hours is null or hours < 1 or hours > 168 then raise exception 'hours must be between 1 and 168'; end if;
    update public.orders set due_at = greatest(coalesce(due_at, now()), now()) + make_interval(hours => hours) where id = oid;
    insert into public.notifications (user_id, title, body, data)
    values (o.mofaser_id, 'تم تمديد مهلة الطلب', format('أضافت الإدارة %s ساعة لمهلة الرد', hours),
            jsonb_build_object('type', 'order', 'order_id', oid, 'conversation_id', o.conversation_id));
  elsif action = 'mark_completed' then
    if o.status <> 'answered' then raise exception 'only answered orders can be completed'; end if;
    update public.orders set status = 'completed', completed_at = now() where id = oid;
  elsif action = 'cancel_unpaid' then
    if o.status <> 'pending_payment' then raise exception 'only unpaid orders can be cancelled here'; end if;
    -- An open card / mada checkout could still be paid after the cancel (charged, then refunded):
    -- those are stopped by the payments function and housekeeping, not here.
    if o.payment_intent_id is not null or o.provider_payment_id is not null then
      raise exception 'order has an open card checkout; it is cancelled automatically';
    end if;
    update public.orders set status = 'cancelled' where id = oid;
    insert into public.notifications (user_id, title, body, data)
    values (o.user_id, 'أُلغي الطلب غير المدفوع', 'ألغت الإدارة طلبك لأن الدفع لم يكتمل. تواصل مع الدعم إن كنت دفعت المبلغ',
            jsonb_build_object('type', 'order', 'order_id', oid));
  else
    raise exception 'unknown action %', action;
  end if;

  perform public.admin_audit('order.' || action, 'order', oid::text,
    jsonb_strip_nulls(jsonb_build_object('from_status', o.status, 'hours', hours, 'note', left(note, 500))));
  return (select status::text from public.orders where id = oid);
end $$;
revoke execute on function public.admin_order_action(uuid, text, int, text) from public, anon;
grant execute on function public.admin_order_action(uuid, text, int, text) to authenticated;

-- English text for the new notification (see notifications_localize).
create or replace function public.admin_tools_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.title = 'تم تمديد مهلة الطلب' and exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Order deadline extended';
    new.body := regexp_replace(new.body, '^أضافت الإدارة (\d+) ساعة لمهلة الرد$', 'The admin added \1 hours to the reply deadline');
  elsif new.title = 'أُلغي الطلب غير المدفوع' and exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := 'Unpaid request cancelled';
    new.body := 'The admin cancelled your request because payment was not completed. Contact support if you paid.';
  end if;
  return new;
end $$;
revoke execute on function public.admin_tools_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_admin_tools_en on public.notifications;
create trigger notifications_admin_tools_en before insert on public.notifications
  for each row when (new.title in ('تم تمديد مهلة الطلب', 'أُلغي الطلب غير المدفوع'))
  execute function public.admin_tools_notification_en();

-- Search helpers: trigram-free, but the name/title filters only run on admin screens.
create index if not exists orders_created_desc_idx on public.orders (created_at desc);
