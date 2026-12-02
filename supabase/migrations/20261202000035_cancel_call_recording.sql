-- Call recording cancelled (owner decision 2026-12-02, same day): calls are NOT recorded.
-- Undoes migration 034. Kept as a new migration because 034 may already be applied.

-- housekeeping() back to its migration-020 form (no recording retention wake-up).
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
  if exists (select 1 from public.orders where status = 'refund_pending') then
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/maintenance',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
                 (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
      body := '{}'::jsonb);
  end if;
end $$;
revoke execute on function public.housekeeping() from public, anon, authenticated;

drop function if exists public.recordings_expired();
drop table if exists public.call_recordings;
drop table if exists public.call_consents;
alter table public.app_settings drop column if exists feature_call_recording;

-- The private bucket goes too when it is empty. If recordings were already made,
-- delete them in Supabase -> Storage -> call-recordings first, then the bucket.
delete from storage.buckets b
 where b.id = 'call-recordings'
   and not exists (select 1 from storage.objects o where o.bucket_id = 'call-recordings');
