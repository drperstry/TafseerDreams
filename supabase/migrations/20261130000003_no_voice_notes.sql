-- Product decision: no file uploads at all, so voice notes are retired.
-- Text chat and live voice calls stay. Existing rows are kept (NOT VALID), and
-- old audio files are still cleaned up by the maintenance function.
drop policy if exists audio_write on storage.objects;

update public.services set active = false where kind = 'voice_note';

alter table public.services
  add constraint services_no_voice_note check (kind <> 'voice_note') not valid;
alter table public.messages
  add constraint messages_no_voice check (kind <> 'voice') not valid;
alter table public.orders
  add constraint orders_no_dream_audio check (dream_audio_path is null) not valid;
