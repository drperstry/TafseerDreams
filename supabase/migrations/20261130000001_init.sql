-- TafseerDreams core schema
-- Roles: user (normal user / الرائي), mofaser (مفسر), admin.
-- Everything is protected by Row Level Security; privileged writes happen in
-- Edge Functions using the service role.

create extension if not exists pgcrypto;
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('user', 'mofaser', 'admin');
create type public.service_kind as enum ('text', 'voice_note', 'voice_call');
create type public.order_status as enum (
  'pending_payment', 'paid', 'in_progress', 'answered', 'completed',
  'cancelled', 'expired', 'refund_pending', 'refunded'
);
create type public.conversation_kind as enum ('consultation', 'admin_mofaser', 'support');
create type public.message_kind as enum ('text', 'voice', 'system');
create type public.application_status as enum ('pending', 'approved', 'rejected');
create type public.ledger_kind as enum ('earning', 'commission', 'refund', 'payout');

-- ---------------------------------------------------------------------------
-- Settings (single row, admin-editable)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  id smallint primary key default 1 check (id = 1),
  app_name text not null default 'Tafseer',
  commission_percent numeric(5,2) not null default 20 check (commission_percent between 0 and 100),
  currency text not null default 'SAR',
  min_price_cents int not null default 500,
  max_offers_per_day int not null default 2,
  default_sla_hours int not null default 24,
  audio_retention_days int not null default 90,
  support_email text,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1);

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'user',
  display_name text not null default '',
  avatar_url text,
  bio text,
  specialties text[] not null default '{}',
  languages text[] not null default '{ar}',
  is_available boolean not null default true,
  is_verified boolean not null default false,
  is_suspended boolean not null default false,
  commission_override numeric(5,2) check (commission_override between 0 and 100),
  stripe_account_id text,
  rating_avg numeric(3,2) not null default 0,
  rating_count int not null default 0,
  followers_count int not null default 0,
  completed_orders int not null default 0,
  avg_response_minutes int,
  locale text not null default 'ar',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role) where role = 'mofaser';

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.current_role_is(r public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = r);
$$;

-- New auth user -> profile
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only admins (or the service role) can change role / moderation / money fields.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- service role, admins, and internal trigger cascades (counters/ratings) may write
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
     or new.completed_orders is distinct from old.completed_orders then
    raise exception 'not allowed to change protected profile fields';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- Mofaser applications (only admin grants the role)
-- ---------------------------------------------------------------------------
create table public.mofaser_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  bio text not null,
  specialties text[] not null default '{}',
  experience text,
  status public.application_status not null default 'pending',
  admin_note text,
  reviewed_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index one_pending_application on public.mofaser_applications (user_id) where status = 'pending';

create or replace function public.review_application(app_id uuid, approve boolean, note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.mofaser_applications;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  update public.mofaser_applications
     set status = case when approve then 'approved'::application_status else 'rejected'::application_status end,
         admin_note = note, reviewed_by = auth.uid(), reviewed_at = now()
   where id = app_id and status = 'pending'
   returning * into a;
  if a.id is null then raise exception 'application not found'; end if;
  if approve then
    update public.profiles set role = 'mofaser', bio = a.bio, specialties = a.specialties, is_verified = true
     where id = a.user_id and role = 'user';
  end if;
  insert into public.notifications (user_id, title, body, data)
  values (a.user_id,
          case when approve then 'تم قبولك كمفسر' else 'تم رفض طلب الانضمام' end,
          coalesce(note, ''), jsonb_build_object('type', 'application', 'approved', approve));
end $$;

create or replace function public.set_user_role(target uuid, new_role public.app_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if target = auth.uid() and new_role <> 'admin' then raise exception 'cannot demote yourself'; end if;
  update public.profiles set role = new_role where id = target;
end $$;

-- ---------------------------------------------------------------------------
-- Services (each mofaser defines own pricing)
-- ---------------------------------------------------------------------------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  kind public.service_kind not null,
  title text not null,
  description text,
  price_cents int not null check (price_cents >= 0),
  sla_hours int not null default 24 check (sla_hours between 1 and 168),
  call_minutes int check (call_minutes between 5 and 120),
  is_express boolean not null default false,
  max_followups int not null default 2,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index services_mofaser_idx on public.services (mofaser_id) where active;

create or replace function public.guard_service() returns trigger
language plpgsql security definer set search_path = public as $$
declare min_price int;
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' or public.is_admin() then return new; end if;
  if not exists (select 1 from public.profiles where id = new.mofaser_id and role = 'mofaser' and not is_suspended) then
    raise exception 'only active mofasers can offer services';
  end if;
  select min_price_cents into min_price from public.app_settings where id = 1;
  if new.price_cents > 0 and new.price_cents < min_price then
    raise exception 'price below platform minimum';
  end if;
  if new.kind = 'voice_call' and new.call_minutes is null then new.call_minutes := 15; end if;
  return new;
end $$;
create trigger services_guard before insert or update on public.services
  for each row execute function public.guard_service();

-- ---------------------------------------------------------------------------
-- Conversations & messages (consultations, admin<->mofaser, support)
-- ---------------------------------------------------------------------------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind public.conversation_kind not null,
  subject text,
  is_open boolean not null default true,
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  muted boolean not null default false,
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create or replace function public.is_member(conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversation_members where conversation_id = conv and user_id = auth.uid());
$$;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  kind public.message_kind not null default 'text',
  body text,
  audio_path text,
  audio_seconds int,
  created_at timestamptz not null default now(),
  check (kind <> 'text' or (body is not null and length(body) between 1 and 8000)),
  check (kind <> 'voice' or audio_path is not null)
);
create index messages_conv_idx on public.messages (conversation_id, created_at desc);

-- Mask phone numbers / emails / handles in consultations so deals stay on-platform
-- and users are protected from off-platform scams.
create or replace function public.mask_contact_info(t text) returns text
language sql immutable as $$
  select regexp_replace(
           regexp_replace(
             regexp_replace(t, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '•••', 'g'),
             '(\+?[0-9٠-٩][0-9٠-٩ \-]{7,}[0-9٠-٩])', '•••', 'g'),
           '(wa\.me|t\.me|snapchat|instagram\.com|telegram)[^ ]*', '•••', 'gi');
$$;

create or replace function public.before_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare k public.conversation_kind; open boolean;
begin
  select kind, is_open into k, open from public.conversations where id = new.conversation_id;
  if coalesce(auth.role(), 'service_role') <> 'service_role' then
    if not open then raise exception 'conversation is closed'; end if;
    if new.kind = 'system' then raise exception 'system messages are server-only'; end if;
    new.sender_id := auth.uid();
  end if;
  if k = 'consultation' and new.body is not null then
    new.body := public.mask_contact_info(new.body);
  end if;
  return new;
end $$;
create trigger messages_before_insert before insert on public.messages
  for each row execute function public.before_message_insert();

create or replace function public.after_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.conversations
     set last_message_at = new.created_at,
         last_message_preview = case new.kind when 'voice' then '🎤' else left(coalesce(new.body, ''), 120) end
   where id = new.conversation_id;
  update public.conversation_members set last_read_at = new.created_at
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  -- mofaser replied -> consultation becomes in_progress / answered timing
  update public.orders o set status = 'in_progress', first_response_at = coalesce(o.first_response_at, new.created_at)
   where o.conversation_id = new.conversation_id and o.mofaser_id = new.sender_id and o.status = 'paid';
  return new;
end $$;
create trigger messages_after_insert after insert on public.messages
  for each row execute function public.after_message_insert();

-- ---------------------------------------------------------------------------
-- Orders (consultations) + money ledger
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  mofaser_id uuid not null references public.profiles (id),
  service_id uuid not null references public.services (id),
  service_kind public.service_kind not null,
  status public.order_status not null default 'pending_payment',
  dream_text text not null check (length(dream_text) between 10 and 6000),
  dream_audio_path text,
  dreamer_context jsonb not null default '{}', -- gender, marital status, dream time... (optional, helps interpretation)
  is_anonymous boolean not null default true,
  price_cents int not null,
  currency text not null,
  commission_percent numeric(5,2) not null,
  commission_cents int not null,
  mofaser_earnings_cents int not null,
  payment_intent_id text unique,
  conversation_id uuid references public.conversations (id),
  call_minutes int,
  due_at timestamptz,
  paid_at timestamptz,
  first_response_at timestamptz,
  answered_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_mofaser_idx on public.orders (mofaser_id, status);
create index orders_due_idx on public.orders (due_at) where status in ('paid', 'in_progress');

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  order_id uuid references public.orders (id),
  mofaser_id uuid references public.profiles (id),
  kind public.ledger_kind not null,
  amount_cents int not null,
  currency text not null,
  note text,
  created_at timestamptz not null default now()
);
create index ledger_mofaser_idx on public.ledger_entries (mofaser_id);

-- Mofaser marks answered; user confirms completion (auto-complete by cron after 72h)
create or replace function public.mark_order_answered(oid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.orders set status = 'answered', answered_at = now()
   where id = oid and mofaser_id = auth.uid() and status in ('paid', 'in_progress');
  if not found then raise exception 'cannot mark answered'; end if;
  insert into public.notifications (user_id, title, body, data)
  select user_id, 'وصل تفسير رؤياك', 'اضغط لقراءة التفسير', jsonb_build_object('type', 'order', 'order_id', id, 'conversation_id', conversation_id)
    from public.orders where id = oid;
end $$;

create or replace function public.complete_order(oid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.orders set status = 'completed', completed_at = now()
   where id = oid and (user_id = auth.uid() or public.is_admin()) and status in ('answered', 'in_progress');
  if not found then raise exception 'cannot complete'; end if;
end $$;

create or replace function public.after_order_completed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status <> 'completed' then
    update public.profiles set completed_orders = completed_orders + 1 where id = new.mofaser_id;
    update public.conversations set is_open = false where id = new.conversation_id;
  end if;
  return new;
end $$;
create trigger orders_after_update after update on public.orders
  for each row execute function public.after_order_completed();

-- ---------------------------------------------------------------------------
-- Social: follows, reviews, favourites
-- ---------------------------------------------------------------------------
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  notify_offers boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (follower_id, mofaser_id),
  check (follower_id <> mofaser_id)
);
create index follows_mofaser_idx on public.follows (mofaser_id);

create or replace function public.follows_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set followers_count = followers_count + 1 where id = new.mofaser_id;
  else
    update public.profiles set followers_count = greatest(followers_count - 1, 0) where id = old.mofaser_id;
  end if;
  return null;
end $$;
create trigger follows_count_trg after insert or delete on public.follows
  for each row execute function public.follows_count();

create table public.reviews (
  order_id uuid primary key references public.orders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (length(comment) <= 1000),
  mofaser_reply text,
  created_at timestamptz not null default now()
);
create index reviews_mofaser_idx on public.reviews (mofaser_id, created_at desc);

create or replace function public.guard_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.orders where id = new.order_id and user_id = auth.uid()
                  and mofaser_id = new.mofaser_id and status in ('answered', 'completed')) then
    raise exception 'can only review your own answered orders';
  end if;
  new.user_id := auth.uid();
  return new;
end $$;
create trigger reviews_guard before insert on public.reviews
  for each row execute function public.guard_review();

create or replace function public.reviews_aggregate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles p
     set rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.reviews where mofaser_id = new.mofaser_id), 0),
         rating_count = (select count(*) from public.reviews where mofaser_id = new.mofaser_id)
   where p.id = new.mofaser_id;
  return null;
end $$;
create trigger reviews_aggregate_trg after insert or update on public.reviews
  for each row execute function public.reviews_aggregate();

-- ---------------------------------------------------------------------------
-- Offers (mofaser -> followers push), notifications inbox, push tokens
-- ---------------------------------------------------------------------------
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (length(title) <= 80),
  body text not null check (length(body) <= 300),
  service_id uuid references public.services (id) on delete set null,
  discount_percent int check (discount_percent between 1 and 90),
  expires_at timestamptz,
  recipients int not null default 0,
  created_at timestamptz not null default now()
);
create index offers_mofaser_idx on public.offers (mofaser_id, created_at desc);

create table public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles (id),
  audience text not null check (audience in ('mofasers', 'users', 'all')),
  title text not null,
  body text not null,
  recipients int not null default 0,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- ---------------------------------------------------------------------------
-- Passkeys (WebAuthn)
-- ---------------------------------------------------------------------------
create table public.passkey_credentials (
  id text primary key, -- base64url credential id
  user_id uuid not null references auth.users (id) on delete cascade,
  public_key text not null, -- base64url COSE key
  counter bigint not null default 0,
  transports text[],
  device_name text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index passkey_user_idx on public.passkey_credentials (user_id);

create table public.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  user_id uuid references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '5 minutes'
);

-- ---------------------------------------------------------------------------
-- Safety: reports & blocks
-- ---------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_user_id uuid references public.profiles (id) on delete cascade,
  message_id uuid references public.messages (id) on delete set null,
  reason text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Support helpers
-- ---------------------------------------------------------------------------
-- Any user opens a support ticket; all admins are members.
create or replace function public.open_support_ticket(subject text, first_message text)
returns uuid language plpgsql security definer set search_path = public as $$
declare conv uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  insert into public.conversations (kind, subject, created_by) values ('support', subject, auth.uid()) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) values (conv, auth.uid());
  insert into public.conversation_members (conversation_id, user_id)
    select conv, id from public.profiles where role = 'admin' on conflict do nothing;
  insert into public.messages (conversation_id, sender_id, kind, body) values (conv, auth.uid(), 'text', first_message);
  return conv;
end $$;

-- Mofaser <-> admin private channel (one per mofaser, reused)
create or replace function public.open_admin_channel(mofaser uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare conv uuid; m uuid := coalesce(mofaser, auth.uid());
begin
  if not (public.is_admin() or (auth.uid() = m and public.current_role_is('mofaser'))) then
    raise exception 'only admins and mofasers';
  end if;
  select c.id into conv from public.conversations c
    join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id = m
   where c.kind = 'admin_mofaser' limit 1;
  if conv is null then
    insert into public.conversations (kind, subject, created_by) values ('admin_mofaser', 'Admin', auth.uid()) returning id into conv;
    insert into public.conversation_members (conversation_id, user_id) values (conv, m);
    insert into public.conversation_members (conversation_id, user_id)
      select conv, id from public.profiles where role = 'admin' on conflict do nothing;
  end if;
  update public.conversations set is_open = true where id = conv;
  return conv;
end $$;

create or replace function public.close_conversation(conv uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  update public.conversations set is_open = false where id = conv;
end $$;

-- Admin stats (cheap single round trip)
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return jsonb_build_object(
    'users', (select count(*) from profiles where role = 'user'),
    'mofasers', (select count(*) from profiles where role = 'mofaser'),
    'pending_applications', (select count(*) from mofaser_applications where status = 'pending'),
    'orders_30d', (select count(*) from orders where paid_at > now() - interval '30 days'),
    'gmv_30d_cents', (select coalesce(sum(price_cents), 0) from orders where paid_at > now() - interval '30 days' and status not in ('refunded', 'refund_pending')),
    'commission_30d_cents', (select coalesce(sum(commission_cents), 0) from orders where paid_at > now() - interval '30 days' and status not in ('refunded', 'refund_pending')),
    'open_support', (select count(*) from conversations where kind = 'support' and is_open),
    'open_reports', (select count(*) from reports where not resolved),
    'late_orders', (select count(*) from orders where status in ('paid', 'in_progress') and due_at < now())
  );
end $$;

-- Mofaser earnings summary
create or replace function public.my_earnings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'earned_cents', coalesce(sum(amount_cents) filter (where kind = 'earning'), 0),
    'refunded_cents', coalesce(sum(amount_cents) filter (where kind = 'refund'), 0),
    'paid_out_cents', coalesce(sum(amount_cents) filter (where kind = 'payout'), 0),
    'balance_cents', coalesce(sum(case kind when 'earning' then amount_cents when 'refund' then -amount_cents when 'payout' then -amount_cents else 0 end), 0)
  ) from public.ledger_entries where mofaser_id = auth.uid();
$$;

-- Unread counts per conversation for the current user
create or replace function public.my_conversations()
returns table (id uuid, kind public.conversation_kind, subject text, is_open boolean, last_message_at timestamptz,
               last_message_preview text, unread bigint, other_name text, other_avatar text, other_id uuid, order_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.subject, c.is_open, c.last_message_at, c.last_message_preview,
         (select count(*) from messages m where m.conversation_id = c.id and m.created_at > me.last_read_at and m.sender_id is distinct from auth.uid()),
         o.display_name, o.avatar_url, o.id,
         (select ord.id from orders ord where ord.conversation_id = c.id limit 1)
    from conversation_members me
    join conversations c on c.id = me.conversation_id
    left join lateral (
      select p.* from conversation_members cm join profiles p on p.id = cm.user_id
       where cm.conversation_id = c.id and cm.user_id <> auth.uid()
       order by (p.role = 'admin') limit 1) o on true
   where me.user_id = auth.uid()
   order by c.last_message_at desc
   limit 200;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.mofaser_applications enable row level security;
alter table public.services enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.orders enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.follows enable row level security;
alter table public.reviews enable row level security;
alter table public.offers enable row level security;
alter table public.broadcasts enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.passkey_credentials enable row level security;
alter table public.passkey_challenges enable row level security;
alter table public.reports enable row level security;

create policy settings_read on public.app_settings for select using (true);
create policy settings_admin on public.app_settings for update using (public.is_admin());

-- Profiles: mofasers & admins are public; normal users visible to themselves, admins,
-- and people sharing a conversation with them.
create policy profiles_read on public.profiles for select using (
  role in ('mofaser', 'admin') or id = auth.uid() or public.is_admin()
  or exists (select 1 from conversation_members a join conversation_members b on a.conversation_id = b.conversation_id
              where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy profiles_update_self on public.profiles for update using (id = auth.uid() or public.is_admin());

create policy apps_read on public.mofaser_applications for select using (user_id = auth.uid() or public.is_admin());
create policy apps_insert on public.mofaser_applications for insert with check (user_id = auth.uid());

create policy services_read on public.services for select using (active or mofaser_id = auth.uid() or public.is_admin());
create policy services_write on public.services for all using (mofaser_id = auth.uid() or public.is_admin())
  with check (mofaser_id = auth.uid() or public.is_admin());

create policy conv_read on public.conversations for select using (public.is_member(id) or public.is_admin());
create policy members_read on public.conversation_members for select using (public.is_member(conversation_id) or public.is_admin());
create policy members_update_self on public.conversation_members for update using (user_id = auth.uid());

create policy messages_read on public.messages for select using (public.is_member(conversation_id) or public.is_admin());
create policy messages_insert on public.messages for insert with check (public.is_member(conversation_id) and kind in ('text', 'voice'));

create policy orders_read on public.orders for select using (user_id = auth.uid() or mofaser_id = auth.uid() or public.is_admin());
create policy ledger_read on public.ledger_entries for select using (mofaser_id = auth.uid() or public.is_admin());

create policy follows_read on public.follows for select using (follower_id = auth.uid() or mofaser_id = auth.uid() or public.is_admin());
create policy follows_write on public.follows for all using (follower_id = auth.uid()) with check (follower_id = auth.uid());

create policy reviews_read on public.reviews for select using (true);
create policy reviews_insert on public.reviews for insert with check (user_id = auth.uid());
create policy reviews_reply on public.reviews for update using (mofaser_id = auth.uid() or public.is_admin());

create policy offers_read on public.offers for select using (true);
create policy broadcasts_read on public.broadcasts for select using (public.is_admin());

create policy notif_read on public.notifications for select using (user_id = auth.uid());
create policy notif_update on public.notifications for update using (user_id = auth.uid());

create policy push_tokens_self on public.push_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy passkeys_self on public.passkey_credentials for select using (user_id = auth.uid());
create policy passkeys_delete on public.passkey_credentials for delete using (user_id = auth.uid());

create policy reports_insert on public.reports for insert with check (reporter_id = auth.uid());
create policy reports_admin on public.reports for select using (public.is_admin() or reporter_id = auth.uid());
create policy reports_admin_update on public.reports for update using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Storage: private audio bucket, public avatars bucket
-- Path convention: audio/<conversation_id>/<uuid>.m4a
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio', 'audio', false, 5242880, array['audio/mp4', 'audio/m4a', 'audio/aac', 'audio/x-m4a', 'audio/mpeg']),
       ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy audio_read on storage.objects for select
  using (bucket_id = 'audio' and (public.is_member(((storage.foldername(name))[1])::uuid) or public.is_admin()));
create policy audio_write on storage.objects for insert
  with check (bucket_id = 'audio' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy avatars_read on storage.objects for select using (bucket_id = 'avatars');
create policy avatars_write on storage.objects for insert
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Realtime: only messages + notifications (keeps realtime usage/cost low)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.notifications;

-- ---------------------------------------------------------------------------
-- Push dispatch: notifications rows -> Edge Function `push` (action=dispatch)
-- Requires vault secrets 'project_url' and 'service_role_key'.
-- ---------------------------------------------------------------------------
create or replace function public.dispatch_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare url text; key text;
begin
  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';
  if url is null or key is null then return null; end if;
  perform net.http_post(
    url := url || '/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
    body := jsonb_build_object('action', 'dispatch', 'notification_id', new.id));
  return null;
end $$;
create trigger notifications_push after insert on public.notifications
  for each row when (coalesce(new.data ->> 'silent', 'false') <> 'true')
  execute function public.dispatch_push();

-- New message -> notification for the other members (one row each; pushes are
-- collapsed per conversation on device via the conversation_id thread id).
create or replace function public.notify_new_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare sender_name text;
begin
  if new.kind = 'system' then return null; end if;
  select display_name into sender_name from public.profiles where id = new.sender_id;
  insert into public.notifications (user_id, title, body, data)
  select cm.user_id, coalesce(sender_name, 'رسالة جديدة'),
         case new.kind when 'voice' then '🎤 رسالة صوتية' else left(new.body, 140) end,
         jsonb_build_object('type', 'message', 'conversation_id', new.conversation_id)
    from public.conversation_members cm
   where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id and not cm.muted;
  return null;
end $$;
create trigger messages_notify after insert on public.messages
  for each row execute function public.notify_new_message();

-- Housekeeping (pure SQL → no function invocations needed)
create or replace function public.housekeeping() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.passkey_challenges where expires_at < now();
  -- auto-complete answered orders after 72h
  update public.orders set status = 'completed', completed_at = now()
   where status = 'answered' and answered_at < now() - interval '72 hours';
  -- abandoned checkouts
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and created_at < now() - interval '2 hours';
  -- SLA breached with no reply at all -> refund
  update public.orders set status = 'refund_pending'
   where status = 'paid' and due_at < now();
  -- old notifications
  delete from public.notifications where created_at < now() - interval '120 days';
  -- only wake the Edge Function when there is real work (refunds / audio cleanup)
  if exists (select 1 from public.orders where status = 'refund_pending') then
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/maintenance',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
                 (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
      body := '{}'::jsonb);
  end if;
end $$;

select cron.schedule('tafseer-housekeeping', '*/15 * * * *', $$select public.housekeeping()$$);

-- Daily maintenance (audio retention cleanup) at 03:17 UTC — one invocation/day.
select cron.schedule('tafseer-daily', '17 3 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/maintenance',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
               (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
    body := '{}'::jsonb)
$$);
