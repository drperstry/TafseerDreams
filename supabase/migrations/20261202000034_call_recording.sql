-- Call recording (owner decision 2026-12-02): every live voice call is recorded and
-- kept for both participants and admins, with explicit consent.
--  * Each participant must accept "this call is recorded" before getting a call token
--    (`calls` function); the acceptance is stored in call_consents.
--  * When both participants have consented and joined, `calls` starts a LiveKit
--    audio-only room-composite egress that uploads one file per call to the private
--    Storage bucket `call-recordings` (S3 API). Rows in call_recordings.
--  * Participants of the conversation and admins can list recordings; playback goes
--    through short-lived signed URLs from `calls` (action recording_url). Nobody can
--    write or delete through the API; files are removed after
--    app_settings.audio_retention_days by `maintenance`.
--  * Admin switch feature_call_recording (default on).

alter table public.app_settings
  add column if not exists feature_call_recording boolean not null default true;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('call-recordings', 'call-recordings', false, 104857600, array['audio/ogg', 'audio/mp4', 'audio/mpeg'])
on conflict (id) do nothing;

create table if not exists public.call_consents (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  consented_at timestamptz not null default now()
);
create index if not exists call_consents_conv_idx on public.call_consents (conversation_id, consented_at desc);
create index if not exists call_consents_user_idx on public.call_consents (user_id);
alter table public.call_consents enable row level security;
drop policy if exists call_consents_read on public.call_consents;
create policy call_consents_read on public.call_consents for select
  using (user_id = (select auth.uid()) or (select public.is_admin()));
revoke insert, update, delete on public.call_consents from anon, authenticated;

create table if not exists public.call_recordings (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  egress_id text unique,
  storage_path text not null,
  status text not null default 'recording' check (status in ('recording', 'ready', 'failed')),
  started_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists call_recordings_conv_idx on public.call_recordings (conversation_id, started_at desc);
create index if not exists call_recordings_order_idx on public.call_recordings (order_id) where order_id is not null;
create index if not exists call_recordings_age_idx on public.call_recordings (created_at);
alter table public.call_recordings enable row level security;
drop policy if exists call_recordings_read on public.call_recordings;
create policy call_recordings_read on public.call_recordings for select
  using (public.is_member(conversation_id) or (select public.is_admin()));
revoke insert, update, delete on public.call_recordings from anon, authenticated;

-- Housekeeping also wakes `maintenance` when recordings passed the retention period.
create or replace function public.recordings_expired() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.call_recordings r
     where r.created_at < now() - make_interval(days => (select greatest(audio_retention_days, 1) from public.app_settings where id = 1))
  );
$$;
revoke execute on function public.recordings_expired() from public, anon, authenticated;


-- Same housekeeping as migration 020, plus: wake `maintenance` when call recordings
-- passed app_settings.audio_retention_days (it deletes the files and rows).
create or replace function public.housekeeping() returns void
language plpgsql security definer set search_path = public as $$
declare grace interval := make_interval(hours => coalesce((select sla_grace_hours from public.app_settings where id = 1), 48));
begin
  delete from public.passkey_challenges where expires_at < now();
  update public.orders set status = 'completed', completed_at = now()
   where status = 'answered' and answered_at < now() - interval '72 hours';
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and payment_method is distinct from 'bank_transfer' and created_at < now() - interval '2 hours';
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and payment_method = 'bank_transfer' and created_at < now() - interval '72 hours';
  update public.orders set status = 'refund_pending'
   where (status = 'paid' and due_at < now())
      or (status = 'in_progress' and due_at < now() - grace);
  delete from public.notifications where created_at < now() - interval '120 days';
  if exists (select 1 from public.orders where status = 'refund_pending') or public.recordings_expired() then
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/maintenance',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
                 (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
      body := '{}'::jsonb);
  end if;
end $$;
revoke execute on function public.housekeeping() from public, anon, authenticated;
