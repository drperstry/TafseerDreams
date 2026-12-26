-- Owner decision (2026-12-26): no moon/sparkle symbols in the brand, including the system
-- texts. Rewrites the affected functions in place (create or replace keeps their owner,
-- grants and settings), so each notification and its English translation stay matched.
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
              and (p.prosrc like '%🌙%' or p.prosrc like '%✨%') loop
    execute replace(replace(pg_get_functiondef(f.oid), '🌙 ', ''), '✨ ', '');
  end loop;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
              and (p.prosrc like '%🌙%' or p.prosrc like '%✨%')) then
    raise exception 'moon/sparkle symbols are still in a function';
  end if;
end $$;

drop trigger if exists notifications_feed_en on public.notifications;
create trigger notifications_feed_en before insert on public.notifications
  for each row when (new.title in ('رؤيا مفسَّرة بانتظار المراجعة', 'نُشرت رؤياك في «رؤى مفسَّرة»',
                                   'لم تُنشر رؤياك في «رؤى مفسَّرة»', 'نُشر تفسيرك في «رؤى مفسَّرة»'))
  execute function public.public_feed_notification_en();
