-- 1) Phone sign-in (OTP over WhatsApp, Saudi or international numbers)
-- 2) Bank transfer as a payment method (admin confirms the transfer)
-- 3) Complaint management connected to WhatsApp (in-app + WhatsApp Cloud API)

alter table public.app_settings
  add column if not exists feature_phone_signin boolean not null default true,
  add column if not exists feature_bank_transfer boolean not null default true,
  add column if not exists feature_complaints boolean not null default true,
  add column if not exists bank_name text,
  add column if not exists bank_account_name text,
  add column if not exists bank_iban text;

-- Phone-only accounts have no email: never leave display_name empty.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(
    nullif(new.raw_user_meta_data ->> 'display_name', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'مستخدم ' || right(coalesce(new.phone, ''), 4)));
  return new;
end $$;

-- "+966 50-123 4567" / "966501234567" -> "+966501234567" (E.164), else null.
create or replace function public.normalize_phone(p text) returns text
language sql immutable as $$
  select case when d ~ '^[1-9][0-9]{7,14}$' then '+' || d end
    from (select regexp_replace(regexp_replace(coalesce(p, ''), '^\s*00', ''), '[^0-9]', '', 'g') as d) x;
$$;

-- The signed-in user's verified phone (auth.users.phone), for prefilling WhatsApp.
create or replace function public.my_phone() returns text
language sql stable security definer set search_path = public as $$
  select public.normalize_phone(phone) from auth.users where id = auth.uid();
$$;

create or replace function public.notify_admins(title text, body text, data jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, body, data)
  select id, title, body, data from public.profiles where role = 'admin';
$$;
revoke execute on function public.notify_admins(text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Bank transfer
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists payment_method text check (payment_method in ('apple_pay', 'google_pay', 'card', 'bank_transfer', 'free')),
  add column if not exists bank_sender_name text check (length(bank_sender_name) <= 120),
  add column if not exists bank_reference text check (length(bank_reference) <= 120),
  add column if not exists bank_submitted_at timestamptz;
create index if not exists orders_bank_pending_idx on public.orders (created_at)
  where status = 'pending_payment' and payment_method = 'bank_transfer';

-- Dreamer tells us the transfer was made (text only: no receipt uploads).
create or replace function public.submit_bank_transfer(oid uuid, sender_name text, reference text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_feature('bank_transfer');
  if length(trim(coalesce(sender_name, ''))) < 2 then raise exception 'sender name required'; end if;
  update public.orders
     set bank_sender_name = trim(sender_name), bank_reference = nullif(trim(coalesce(reference, '')), ''), bank_submitted_at = now()
   where id = oid and user_id = auth.uid() and status = 'pending_payment' and payment_method = 'bank_transfer';
  if not found then raise exception 'cannot submit transfer for this order'; end if;
  perform public.notify_admins('🏦 حوالة بنكية بانتظار التأكيد', trim(sender_name), jsonb_build_object('type', 'bank_transfer', 'order_id', oid));
end $$;

-- Housekeeping: same as before, but bank transfers get 72h to arrive.
create or replace function public.housekeeping() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.passkey_challenges where expires_at < now();
  update public.orders set status = 'completed', completed_at = now()
   where status = 'answered' and answered_at < now() - interval '72 hours';
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and payment_method is distinct from 'bank_transfer' and created_at < now() - interval '2 hours';
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and payment_method = 'bank_transfer' and created_at < now() - interval '72 hours';
  update public.orders set status = 'refund_pending'
   where status = 'paid' and due_at < now();
  delete from public.notifications where created_at < now() - interval '120 days';
  if exists (select 1 from public.orders where status = 'refund_pending') then
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/maintenance',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
                 (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
      body := '{}'::jsonb);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Complaints (in-app + WhatsApp)
-- ---------------------------------------------------------------------------
create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,  -- ticket number shown to users
  user_id uuid references public.profiles (id) on delete set null,       -- null: unknown WhatsApp number
  order_id uuid references public.orders (id) on delete set null,
  category text not null default 'other' check (category in ('payment', 'interpretation', 'interpreter', 'technical', 'other')),
  subject text not null check (length(subject) between 1 and 160),
  status text not null default 'open' check (status in ('open', 'in_review', 'resolved', 'rejected')),
  channel text not null default 'app' check (channel in ('app', 'whatsapp')),
  whatsapp_phone text check (whatsapp_phone ~ '^\+[1-9][0-9]{7,14}$'),
  resolution text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index complaints_user_idx on public.complaints (user_id, created_at desc);
create index complaints_status_idx on public.complaints (status, created_at desc);
create index complaints_phone_open_idx on public.complaints (whatsapp_phone) where status in ('open', 'in_review');

create table public.complaint_messages (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints (id) on delete cascade,
  sender text not null check (sender in ('user', 'admin', 'system')),
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (length(body) between 1 and 4000),
  via text not null default 'app' check (via in ('app', 'whatsapp')),
  wa_message_id text unique,                 -- WhatsApp id: dedupes webhook retries
  wa_status text,                            -- outbound delivery: sent / failed
  created_at timestamptz not null default now()
);
create index complaint_messages_idx on public.complaint_messages (complaint_id, created_at);

alter table public.complaints enable row level security;
alter table public.complaint_messages enable row level security;
create policy complaints_read on public.complaints for select using (user_id = auth.uid() or public.is_admin());
create policy complaint_messages_read on public.complaint_messages for select
  using (exists (select 1 from public.complaints c where c.id = complaint_id and (c.user_id = auth.uid() or public.is_admin())));
-- No insert/update policies: all writes go through the functions below.

create or replace function public.complaint_status_label(s text) returns text
language sql immutable as $$
  select case s when 'open' then 'مفتوحة' when 'in_review' then 'قيد المراجعة'
                when 'resolved' then 'تم الحل' when 'rejected' then 'مرفوضة' else s end;
$$;

create or replace function public.open_complaint(category text, subject text, details text,
                                                 order_id uuid default null, whatsapp text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; num bigint; phone text;
begin
  perform public.require_feature('complaints');
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if length(trim(coalesce(subject, ''))) = 0 or length(trim(coalesce(details, ''))) < 5 then
    raise exception 'subject and details required';
  end if;
  if (select count(*) from public.complaints c where c.user_id = auth.uid() and c.status in ('open', 'in_review')) >= 5 then
    raise exception 'too many open complaints';
  end if;
  if order_id is not null and not exists (
    select 1 from public.orders o where o.id = open_complaint.order_id and (o.user_id = auth.uid() or o.mofaser_id = auth.uid())) then
    raise exception 'order not found';
  end if;
  phone := coalesce(public.normalize_phone(whatsapp), public.my_phone());
  if nullif(trim(coalesce(whatsapp, '')), '') is not null and public.normalize_phone(whatsapp) is null then
    raise exception 'invalid whatsapp number';
  end if;
  insert into public.complaints (user_id, order_id, category, subject, whatsapp_phone)
  values (auth.uid(), open_complaint.order_id, coalesce(open_complaint.category, 'other'), left(trim(subject), 160), phone)
  returning id, number into cid, num;
  insert into public.complaint_messages (complaint_id, sender, author_id, body)
  values (cid, 'user', auth.uid(), left(trim(details), 4000));
  insert into public.complaint_messages (complaint_id, sender, body)
  values (cid, 'system', format('تم استلام شكواك رقم #%s وسنرد عليك في أقرب وقت. يمكنك الرد هنا أو عبر واتساب.', num));
  perform public.notify_admins(format('📮 شكوى جديدة #%s', num), left(trim(subject), 140),
                               jsonb_build_object('type', 'complaint', 'complaint_id', cid));
  return cid;
end $$;

create or replace function public.add_complaint_message(cid uuid, body text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.complaints;
begin
  select * into c from public.complaints where id = cid for update;
  if not found then raise exception 'complaint not found'; end if;
  if length(trim(coalesce(body, ''))) = 0 then raise exception 'empty message'; end if;
  if public.is_admin() then
    insert into public.complaint_messages (complaint_id, sender, author_id, body) values (cid, 'admin', auth.uid(), left(trim(body), 4000));
    update public.complaints set status = case when status = 'open' then 'in_review' else status end, updated_at = now() where id = cid;
  elsif c.user_id = auth.uid() then
    insert into public.complaint_messages (complaint_id, sender, author_id, body) values (cid, 'user', auth.uid(), left(trim(body), 4000));
    -- writing on a closed complaint reopens it
    update public.complaints set status = case when status in ('resolved', 'rejected') then 'open' else status end,
                                 resolved_at = case when status in ('resolved', 'rejected') then null else resolved_at end,
                                 updated_at = now() where id = cid;
    perform public.notify_admins(format('📮 رد على الشكوى #%s', c.number), left(trim(body), 140),
                                 jsonb_build_object('type', 'complaint', 'complaint_id', cid));
  else
    raise exception 'not allowed';
  end if;
end $$;

create or replace function public.set_complaint_status(cid uuid, new_status text, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare num bigint;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update public.complaints
     set status = new_status, updated_at = now(),
         resolution = coalesce(nullif(trim(coalesce(note, '')), ''), resolution),
         resolved_at = case when new_status in ('resolved', 'rejected') then now() else null end
   where id = cid and status is distinct from new_status
   returning number into num;
  if num is null then return; end if;
  insert into public.complaint_messages (complaint_id, sender, author_id, body)
  values (cid, 'system', auth.uid(), format('حالة الشكوى #%s: %s%s', num, public.complaint_status_label(new_status),
          case when nullif(trim(coalesce(note, '')), '') is not null then E'\n' || trim(note) else '' end));
end $$;

-- Inbound WhatsApp text (called by the `whatsapp` Edge Function with the service role).
-- Appends to the sender's open complaint, or opens a new one.
create or replace function public.whatsapp_inbound(phone text, body text, wa_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p text := public.normalize_phone(phone); c public.complaints; uid uuid; is_new boolean := false;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service only'; end if;
  if p is null or length(trim(coalesce(body, ''))) = 0 then return jsonb_build_object('ignored', true); end if;
  if wa_id is not null and exists (select 1 from public.complaint_messages where wa_message_id = wa_id) then
    return jsonb_build_object('duplicate', true);
  end if;
  select * into c from public.complaints
   where whatsapp_phone = p and status in ('open', 'in_review') order by created_at desc limit 1 for update;
  if not found then
    if not public.feature_enabled('complaints') then return jsonb_build_object('disabled', true); end if;
    select u.id into uid from auth.users u where public.normalize_phone(u.phone) = p limit 1;
    insert into public.complaints (user_id, category, subject, channel, whatsapp_phone)
    values (uid, 'other', left(trim(body), 80), 'whatsapp', p) returning * into c;
    is_new := true;
  end if;
  insert into public.complaint_messages (complaint_id, sender, author_id, body, via, wa_message_id)
  values (c.id, 'user', c.user_id, left(trim(body), 4000), 'whatsapp', wa_id);
  update public.complaints set updated_at = now() where id = c.id;
  if is_new then
    insert into public.complaint_messages (complaint_id, sender, body)
    values (c.id, 'system', format('تم استلام شكواك رقم #%s وسنرد عليك هنا قريبًا.', c.number));
    perform public.notify_admins(format('📮 شكوى واتساب #%s', c.number), left(trim(body), 140),
                                 jsonb_build_object('type', 'complaint', 'complaint_id', c.id));
  else
    perform public.notify_admins(format('📮 رد واتساب على #%s', c.number), left(trim(body), 140),
                                 jsonb_build_object('type', 'complaint', 'complaint_id', c.id));
  end if;
  return jsonb_build_object('complaint_id', c.id, 'number', c.number, 'new', is_new);
end $$;
revoke execute on function public.whatsapp_inbound(text, text, text) from public, anon, authenticated;

-- Admin/system messages -> in-app notification + WhatsApp (only when there is a number).
create or replace function public.after_complaint_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.complaints; url text; key text;
begin
  if new.sender = 'user' then return null; end if;
  select * into c from public.complaints where id = new.complaint_id;
  if c.user_id is not null then
    insert into public.notifications (user_id, title, body, data)
    values (c.user_id, format('الشكوى #%s', c.number), left(new.body, 140),
            jsonb_build_object('type', 'complaint', 'complaint_id', c.id));
  end if;
  if c.whatsapp_phone is null then return null; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';
  if url is null or key is null then return null; end if;
  perform net.http_post(
    url := url || '/functions/v1/whatsapp',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
    body := jsonb_build_object('action', 'send', 'message_id', new.id));
  return null;
end $$;
create trigger complaint_messages_after after insert on public.complaint_messages
  for each row execute function public.after_complaint_message();
