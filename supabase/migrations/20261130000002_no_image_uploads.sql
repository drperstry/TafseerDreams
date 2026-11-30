-- Product decision: no user image uploads. Remove the write policies on the
-- avatars bucket so nobody can upload or replace images (reads stay so any
-- existing URLs keep working; avatars fall back to initials in the app).
drop policy if exists avatars_write on storage.objects;
drop policy if exists avatars_update on storage.objects;
