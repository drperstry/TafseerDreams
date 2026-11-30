-- Local dev seed. Promote your first account to admin after signing up:
--   update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
-- (Run this once in the SQL editor; afterwards admins manage roles in-app.)
update public.app_settings set app_name = 'Tafseer', commission_percent = 20, currency = 'SAR' where id = 1;
