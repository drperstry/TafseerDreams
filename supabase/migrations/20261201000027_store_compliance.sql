-- Store compliance (App Store Review Guidelines + Google Play policies).
-- 1. Sign in with Apple switch (feature_apple_signin; the app hides the button like Google's).
-- 2. UGC safety (Guideline 1.2): users can block each other. A blocked pair cannot
--    message or call in consultations, and no new order can be placed between them.
--    Support/admin channels are exempt. Blocks and reports notify the admins.
-- 3. Age gate: profiles.terms_accepted_at (18+ and Terms), set once by accept_terms();
--    the payments function requires it before the first order.

-- ---------------------------------------------------------------------------
-- 1. Feature switch
-- ---------------------------------------------------------------------------
alter table public.app_settings add column if not exists feature_apple_signin boolean not null default true;

-- ---------------------------------------------------------------------------
-- 3. Terms / 18+ confirmation
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
grant select (terms_accepted_at) on public.profiles to anon, authenticated;

-- Clients can only set it once, to the server time (never back-date or clear it).
create or replace function public.guard_terms_accepted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' or public.is_admin() then return new; end if;
  if old.terms_accepted_at is not null then
    new.terms_accepted_at := old.terms_accepted_at;
  elsif new.terms_accepted_at is not null then
    new.terms_accepted_at := now();
  end if;
  return new;
end $$;
revoke execute on function public.guard_terms_accepted() from public, anon, authenticated;
drop trigger if exists profiles_terms_accepted on public.profiles;
create trigger profiles_terms_accepted before update of terms_accepted_at on public.profiles
  for each row execute function public.guard_terms_accepted();

create or replace function public.accept_terms() returns timestamptz
language plpgsql security definer set search_path = public as $$
declare ts timestamptz;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  update public.profiles set terms_accepted_at = coalesce(terms_accepted_at, now())
   where id = auth.uid() returning terms_accepted_at into ts;
  return ts;
end $$;
revoke execute on function public.accept_terms() from public, anon;
grant execute on function public.accept_terms() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Blocking
-- ---------------------------------------------------------------------------
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);
alter table public.user_blocks enable row level security;
-- Own rows only (admins can read all). Writes go through block_user / unblock_user.
create policy user_blocks_read on public.user_blocks for select
  using (blocker_id = (select auth.uid()) or (select public.is_admin()));
create policy user_blocks_delete on public.user_blocks for delete using (blocker_id = (select auth.uid()));

-- True when either user blocked the other.
create or replace function public.blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks
                  where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;
revoke execute on function public.blocked_between(uuid, uuid) from public, anon, authenticated;

-- True when uid may not talk in this conversation because of a block (support is exempt).
create or replace function public.conversation_blocked(conv uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.conversations c
      join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id <> uid
      join public.profiles p on p.id = cm.user_id and p.role <> 'admin'
     where c.id = conv and c.kind <> 'support'
       and public.blocked_between(uid, cm.user_id))
  and not exists (select 1 from public.profiles where id = uid and role = 'admin');
$$;
revoke execute on function public.conversation_blocked(uuid, uuid) from public, anon, authenticated;

create or replace function public.block_user(target uuid, reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if target is null or target = auth.uid() then raise exception 'cannot block this user'; end if;
  if exists (select 1 from public.profiles where id = target and role = 'admin') then
    raise exception 'cannot block support' using hint = 'cannot_block_admin';
  end if;
  if not exists (select 1 from public.profiles where id = target) then raise exception 'user not found'; end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (auth.uid(), target) on conflict do nothing;
  if found then
    -- Admins review blocks like reports (the report trigger notifies them).
    insert into public.reports (reporter_id, target_user_id, reason)
    values (auth.uid(), target, left('حظر المستخدم' || coalesce(': ' || nullif(trim(reason), ''), ''), 500));
  end if;
end $$;
revoke execute on function public.block_user(uuid, text) from public, anon;
grant execute on function public.block_user(uuid, text) to authenticated;

create or replace function public.unblock_user(target uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = target;
$$;
revoke execute on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

-- Blocked users list for Profile. Dreamers who sent me anonymous requests stay nameless.
create or replace function public.my_blocked_users()
returns table (user_id uuid, display_name text, role public.app_role, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.blocked_id,
         case when exists (select 1 from orders o where o.mofaser_id = auth.uid() and o.user_id = b.blocked_id and o.is_anonymous)
              then null else p.display_name end,
         p.role, b.created_at
    from user_blocks b join profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$$;
revoke execute on function public.my_blocked_users() from public, anon;
grant execute on function public.my_blocked_users() to authenticated;

-- Messages: build on the latest definition (init) and add the block check.
create or replace function public.before_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare k public.conversation_kind; open boolean;
begin
  select kind, is_open into k, open from public.conversations where id = new.conversation_id;
  if coalesce(auth.role(), 'service_role') <> 'service_role' then
    if not open then raise exception 'conversation is closed'; end if;
    if new.kind = 'system' then raise exception 'system messages are server-only'; end if;
    new.sender_id := auth.uid();
    if k <> 'support' and public.conversation_blocked(new.conversation_id, auth.uid()) then
      raise exception 'user_blocked' using hint = 'user_blocked';
    end if;
  end if;
  if k = 'consultation' and new.body is not null then
    new.body := public.mask_contact_info(new.body);
  end if;
  return new;
end $$;

-- Orders: no new order between a blocked pair (orders are inserted by the payments function).
create or replace function public.guard_order_block() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.blocked_between(new.user_id, new.mofaser_id) then
    raise exception 'user_blocked' using hint = 'user_blocked';
  end if;
  return new;
end $$;
revoke execute on function public.guard_order_block() from public, anon, authenticated;
drop trigger if exists orders_block on public.orders;
create trigger orders_block before insert on public.orders
  for each row execute function public.guard_order_block();

-- Chat list flags conversations with someone I blocked and hides their preview.
-- (Return type changes, so drop first; built on the 019 definition.)
drop function if exists public.my_conversations();
create function public.my_conversations()
returns table (id uuid, kind public.conversation_kind, subject text, is_open boolean, last_message_at timestamptz,
               last_message_preview text, unread bigint, other_name text, other_avatar text, other_id uuid, order_id uuid,
               blocked boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.subject, c.is_open, c.last_message_at,
         case when blk.me then null else c.last_message_preview end,
         case when blk.me then 0::bigint else
           (select count(*) from messages m where m.conversation_id = c.id and m.created_at > me.last_read_at and m.sender_id is distinct from auth.uid()) end,
         case when anon.hidden then null else o.display_name end,
         case when anon.hidden then null else o.avatar_url end,
         case when anon.hidden then null else o.id end,
         (select ord.id from orders ord where ord.conversation_id = c.id limit 1),
         blk.me
    from conversation_members me
    join conversations c on c.id = me.conversation_id
    left join lateral (
      select p.* from conversation_members cm join profiles p on p.id = cm.user_id
       where cm.conversation_id = c.id and cm.user_id <> auth.uid()
       order by (p.role = 'admin') limit 1) o on true
    cross join lateral (select public.anonymous_to(auth.uid(), o.id, c.id) as hidden) anon
    cross join lateral (select c.kind <> 'support' and exists (
      select 1 from user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = o.id) as me) blk
   where me.user_id = auth.uid()
   order by c.last_message_at desc
   limit 200;
$$;
revoke execute on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;

-- ---------------------------------------------------------------------------
-- Reports (and blocks) notify admins; the Terms promise review within 24 hours.
-- ---------------------------------------------------------------------------
create or replace function public.after_report_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_admins('🚩 بلاغ جديد', left(new.reason, 140),
                               jsonb_build_object('type', 'report', 'report_id', new.id));
  return null;
end $$;
revoke execute on function public.after_report_insert() from public, anon, authenticated;
drop trigger if exists reports_notify on public.reports;
create trigger reports_notify after insert on public.reports
  for each row execute function public.after_report_insert();

create or replace function public.report_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := '🚩 New report';
    new.body := regexp_replace(new.body, '^حظر المستخدم', 'User blocked');
  end if;
  return new;
end $$;
revoke execute on function public.report_notification_en() from public, anon, authenticated;
drop trigger if exists notifications_report_en on public.notifications;
create trigger notifications_report_en before insert on public.notifications
  for each row when (new.title = '🚩 بلاغ جديد')
  execute function public.report_notification_en();
