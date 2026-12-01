-- Behavioural test of RLS + triggers. Runs against a plain Postgres with the
-- Supabase stubs in supabase/tests/stubs.sql (see README "Testing").
\set ON_ERROR_STOP 1
grant usage on schema public, storage to authenticated, service_role;
-- table privileges come from Supabase-style default privileges (tests/stubs.sql)
grant all on storage.objects to authenticated;

insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a', 'admin@x.com'),
 ('00000000-0000-0000-0000-00000000000b', 'mofaser@x.com'),
 ('00000000-0000-0000-0000-00000000000c', 'user@x.com');
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
end $$;

-- 1. normal user cannot self-promote
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
do $$ begin
  update profiles set role = 'admin' where id = auth.uid();
  raise exception 'FAIL: self promotion allowed';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok 1: self-promotion blocked (%)', sqlerrm;
end $$;
-- user may edit own display name
update profiles set display_name = 'Sara' where id = auth.uid();

-- 2. applicant applies, cannot create services yet
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into mofaser_applications (user_id, bio, specialties) values (auth.uid(), 'خبرة 10 سنوات', '{رؤى,أحلام}');
do $$ begin
  insert into services (mofaser_id, kind, title, price_cents) values (auth.uid(), 'text', 'x', 1000);
  raise exception 'FAIL: non-mofaser created service';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok 2: service blocked before approval';
end $$;

-- 3. admin approves
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select review_application((select id from mofaser_applications limit 1), true, 'أهلا');
do $$ begin
  if (select role from profiles where id = '00000000-0000-0000-0000-00000000000b') <> 'mofaser' then raise exception 'FAIL approve'; end if;
  raise notice 'ok 3: approved -> mofaser';
end $$;

-- 4. mofaser creates services; below min price rejected
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into services (mofaser_id, kind, title, price_cents, sla_hours) values (auth.uid(), 'text', 'تفسير كتابي', 3000, 24);
insert into services (mofaser_id, kind, title, price_cents) values (auth.uid(), 'voice_call', 'مكالمة', 9000);
do $$ begin
  insert into services (mofaser_id, kind, title, price_cents) values (auth.uid(), 'text', 'cheap', 100);
  raise exception 'FAIL min price';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok 4: min price enforced';
end $$;
do $$ begin
  if (select call_minutes from services where kind='voice_call') <> 15 then raise exception 'FAIL default call minutes'; end if;
end $$;
do $$ begin
  insert into services (mofaser_id, kind, title, price_cents) values (auth.uid(), 'voice_note', 'صوتي', 5000);
  raise exception 'FAIL voice_note allowed';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok 4b: voice-note services blocked';
end $$;

-- 5. user follows + sees services
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into follows (follower_id, mofaser_id) values (auth.uid(), '00000000-0000-0000-0000-00000000000b');
do $$ begin
  if (select count(*) from services) <> 2 then raise exception 'FAIL services visibility'; end if;
  if (select followers_count from profiles where id = '00000000-0000-0000-0000-00000000000b') <> 1 then raise exception 'FAIL followers'; end if;
  raise notice 'ok 5: follow counter + service visibility';
end $$;

-- 6. service role activates an order (what the payments function does)
reset role;
select set_config('request.jwt.claim.role', 'service_role', false);
insert into orders (id, user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status)
select '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000c', mofaser_id, id, kind, 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'paid'
  from services where kind = 'text';
insert into conversations (id, kind) values ('00000000-0000-0000-0000-0000000000c1', 'consultation');
insert into conversation_members values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000b'),
                                        ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c');
update orders set conversation_id = '00000000-0000-0000-0000-0000000000c1', due_at = now() + interval '1 day';

-- 7. chat: contact info masked, mofaser reply moves order to in_progress
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into messages (conversation_id, body) values ('00000000-0000-0000-0000-0000000000c1', 'كلمني على 0551234567 أو a@b.com');
do $$ begin
  if (select body from messages order by created_at desc limit 1) like '%0551234567%' then raise exception 'FAIL mask'; end if;
  raise notice 'ok 7a: masked -> %', (select body from messages order by created_at desc limit 1);
end $$;
do $$ begin
  insert into messages (conversation_id, kind, body) values ('00000000-0000-0000-0000-0000000000c1', 'system', 'x');
  raise exception 'FAIL system msg';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok 7b: users cannot send system messages';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into messages (conversation_id, body) values ('00000000-0000-0000-0000-0000000000c1', 'الطيران فوق البحر يدل على ...');
do $$ begin
  if (select status from orders) <> 'in_progress' then raise exception 'FAIL in_progress'; end if;
  raise notice 'ok 7c: order in_progress, notifications=%', (select count(*) from notifications);
end $$;
-- 7d. unread counts for badges: user sees the mofaser's reply + own notifications
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare u jsonb := my_unread_counts(); begin
  if (u->>'chats')::int < 1 then raise exception 'FAIL unread chats %', u; end if;
  if (u->>'notifications')::int <> (select count(*) from notifications where user_id = auth.uid() and read_at is null) then raise exception 'FAIL unread notifications %', u; end if;
  update conversation_members set last_read_at = now() where conversation_id = '00000000-0000-0000-0000-0000000000c1' and user_id = auth.uid();
  update notifications set read_at = now() where user_id = auth.uid();
  u := my_unread_counts();
  if (u->>'chats')::int <> 0 or (u->>'notifications')::int <> 0 then raise exception 'FAIL unread after read %', u; end if;
  raise notice 'ok 7d: unread counts';
end $$;

-- 8. outsider (admin is excluded? no—admin may read) ; third user cannot read chat
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'other@x.com');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if (select count(*) from messages) <> 0 then raise exception 'FAIL outsider reads messages'; end if;
  if (select count(*) from orders) <> 0 then raise exception 'FAIL outsider reads orders'; end if;
  if exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000c') then raise exception 'FAIL outsider sees user profile'; end if;
  raise notice 'ok 8: outsider isolation';
end $$;

-- 9. answered -> review -> rating; complete closes conversation
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select mark_order_answered('00000000-0000-0000-0000-0000000000f1');
-- 9a. follow-up limit: after answered, dreamer may send services.max_followups (2) messages
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into messages (conversation_id, body) values ('00000000-0000-0000-0000-0000000000c1', 'سؤال متابعة 1');
insert into messages (conversation_id, body) values ('00000000-0000-0000-0000-0000000000c1', 'سؤال متابعة 2');
do $$ begin
  begin insert into messages (conversation_id, body) values ('00000000-0000-0000-0000-0000000000c1', 'سؤال متابعة 3'); raise exception 'FAIL third follow-up allowed';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'followup_limit_reached' then raise exception 'FAIL wrong error %', sqlerrm; end if; end;
  if (select followups_used from orders) <> 2 then raise exception 'FAIL followups_used'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into messages (conversation_id, body) values ('00000000-0000-0000-0000-0000000000c1', 'رد المفسر لا يُحتسب');
do $$ begin raise notice 'ok 9a: follow-up limit'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into reviews (order_id, user_id, mofaser_id, rating, comment) values ('00000000-0000-0000-0000-0000000000f1', auth.uid(), '00000000-0000-0000-0000-00000000000b', 5, 'ممتاز');
select complete_order('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  if (select rating_avg from profiles where id = '00000000-0000-0000-0000-00000000000b') <> 5 then raise exception 'FAIL rating'; end if;
  if (select completed_orders from profiles where id = '00000000-0000-0000-0000-00000000000b') <> 1 then raise exception 'FAIL completed count'; end if;
  raise notice 'ok 9: rating + completion';
end $$;

-- 9b. mofaser replies to review; cannot change the rating; user cannot reply
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update reviews set mofaser_reply = '  شكرا لك  ' where order_id = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  if (select mofaser_reply from reviews where order_id = '00000000-0000-0000-0000-0000000000f1') <> 'شكرا لك' then raise exception 'FAIL reply'; end if;
  if (select replied_at from reviews where order_id = '00000000-0000-0000-0000-0000000000f1') is null then raise exception 'FAIL replied_at'; end if;
  begin update reviews set rating = 1 where order_id = '00000000-0000-0000-0000-0000000000f1'; raise exception 'FAIL mofaser changed rating';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  raise notice 'ok 9b: review reply';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update reviews set mofaser_reply = 'hack' where order_id = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  if (select mofaser_reply from reviews where order_id = '00000000-0000-0000-0000-0000000000f1') <> 'شكرا لك' then raise exception 'FAIL user edited reply'; end if;
end $$;

-- 10. support ticket + admin channel
select open_support_ticket('مشكلة دفع', 'لم يصلني التفسير');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select open_admin_channel();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin perform open_admin_channel(); raise exception 'FAIL user opened admin channel';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from my_conversations()) <> 2 then raise exception 'FAIL my_conversations %', (select count(*) from my_conversations()); end if;
  raise notice 'ok 10: support + admin channel';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select admin_stats();

-- 11. admin feature switches: only admins change them; SQL blocks disabled features for everyone
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update app_settings set feature_follows = false where id = 1;
do $$ begin
  if not feature_enabled('follows') then raise exception 'FAIL non-admin changed feature switch'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update app_settings set feature_follows = false, feature_support_tickets = false, feature_voice_calls = false,
  feature_new_orders = false, feature_mofaser_applications = false where id = 1;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  begin insert into follows (follower_id, mofaser_id) values (auth.uid(), '00000000-0000-0000-0000-00000000000b'); raise exception 'FAIL follow while disabled';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform open_support_ticket('x', 'y'); raise exception 'FAIL support while disabled';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into mofaser_applications (user_id, bio) values (auth.uid(), 'bio bio bio bio bio bio'); raise exception 'FAIL application while disabled';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  begin insert into services (mofaser_id, kind, title, price_cents) values (auth.uid(), 'voice_call', 'x', 9000); raise exception 'FAIL call service while disabled';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  -- deactivating a service of a disabled kind is still allowed
  update services set active = false where kind = 'voice_call';
  -- other conversations (admin channel) are unaffected by the support switch
  perform open_admin_channel();
end $$;
reset role;
select set_config('request.jwt.claim.role', 'service_role', false);
do $$ begin
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents)
    select '00000000-0000-0000-0000-00000000000c', mofaser_id, id, kind, 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400 from services where kind = 'text';
    raise exception 'FAIL order while new orders paused';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update app_settings set feature_follows = true, feature_support_tickets = true, feature_voice_calls = true,
    feature_new_orders = true, feature_mofaser_applications = true where id = 1;
  if not feature_enabled('follows') then raise exception 'FAIL re-enable'; end if;
  raise notice 'ok 11: feature switches';
end $$;

-- 12. interpreter profile details: own fields editable, counters server-only,
--     dream fulfilled once per order, profile views once per viewer per day
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update profiles set years_experience = 12, contact_hours = 'يوميًا ٨م–١٢ص' where id = auth.uid();
do $$ begin
  begin update profiles set fulfilled_count = 99 where id = auth.uid(); raise exception 'FAIL mofaser set fulfilled_count';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update profiles set profile_views = 99 where id = auth.uid(); raise exception 'FAIL mofaser set profile_views';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform record_profile_view(auth.uid()); -- own views don't count
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select record_profile_view('00000000-0000-0000-0000-00000000000b');
select record_profile_view('00000000-0000-0000-0000-00000000000b');
select mark_dream_fulfilled('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  begin perform mark_dream_fulfilled('00000000-0000-0000-0000-0000000000f1'); raise exception 'FAIL fulfilled twice';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select fulfilled_count from profiles where id = '00000000-0000-0000-0000-00000000000b') <> 1 then raise exception 'FAIL fulfilled_count'; end if;
  if (select profile_views from profiles where id = '00000000-0000-0000-0000-00000000000b') <> 1 then raise exception 'FAIL profile_views %', (select profile_views from profiles where id = '00000000-0000-0000-0000-00000000000b'); end if;
  if (select years_experience from profiles where id = '00000000-0000-0000-0000-00000000000b') <> 12 then raise exception 'FAIL years_experience'; end if;
  raise notice 'ok 12: profile details + achievements';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  begin perform mark_dream_fulfilled('00000000-0000-0000-0000-0000000000f1'); raise exception 'FAIL outsider marked fulfilled';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;

-- 13. phone-only sign-up gets a display name; bank transfer flow
reset role;
insert into auth.users (id, phone) values ('00000000-0000-0000-0000-0000000000e1', '966501234567');
do $$ begin
  if (select display_name from profiles where id = '00000000-0000-0000-0000-0000000000e1') <> 'مستخدم 4567' then raise exception 'FAIL phone display name'; end if;
  if normalize_phone('00966 50-123 4567') <> '+966501234567' or normalize_phone('+44 7700 900123') <> '+447700900123' or normalize_phone('abc') is not null then
    raise exception 'FAIL normalize_phone';
  end if;
end $$;
select set_config('request.jwt.claim.role', 'service_role', false);
insert into orders (id, user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
select '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000000c', mofaser_id, id, kind, 'رأيت أني أمشي في حديقة', 3000, 'SAR', 20, 600, 2400, 'bank_transfer'
  from services where kind = 'text';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  begin perform submit_bank_transfer('00000000-0000-0000-0000-0000000000f2', 'محمد', '123'); raise exception 'FAIL outsider submitted transfer';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select submit_bank_transfer('00000000-0000-0000-0000-0000000000f2', 'سارة محمد', 'TRX-998');
do $$ begin
  if (select bank_submitted_at from orders where id = '00000000-0000-0000-0000-0000000000f2') is null then raise exception 'FAIL bank submitted'; end if;
  raise notice 'ok 13: phone sign-up + bank transfer';
end $$;
reset role;
update orders set created_at = now() - interval '3 hours' where id = '00000000-0000-0000-0000-0000000000f2';
select housekeeping();
do $$ begin
  if (select status from orders where id = '00000000-0000-0000-0000-0000000000f2') <> 'pending_payment' then raise exception 'FAIL bank order cancelled too early'; end if;
end $$;

-- 14. complaints: open in app, admin reply + status, WhatsApp inbound, isolation
update auth.users set phone = '966550001111' where id = '00000000-0000-0000-0000-00000000000c';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare cid uuid; begin
  begin perform open_complaint('payment', 'x', 'details here', null, '12'); raise exception 'FAIL bad whatsapp accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  -- someone else's number would route their WhatsApp replies into this complaint
  begin perform open_complaint('payment', 'x', 'details here', null, '+966501234567'); raise exception 'FAIL foreign whatsapp accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  cid := open_complaint('payment', 'تأخر الرد', 'دفعت ولم يرد المفسر', '00000000-0000-0000-0000-0000000000f1', '+966 55 000 1111');
  if (select count(*) from complaint_messages where complaint_id = cid) <> 2 then raise exception 'FAIL complaint messages'; end if;
  if (select whatsapp_phone from complaints where id = cid) <> '+966550001111' then raise exception 'FAIL complaint phone'; end if;
  perform set_config('test.cid', cid::text, false);
  begin perform set_complaint_status(cid, 'resolved'); raise exception 'FAIL user resolved own complaint';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from complaints) then raise exception 'FAIL outsider sees complaints'; end if;
  begin perform add_complaint_message(current_setting('test.cid')::uuid, 'hi'); raise exception 'FAIL outsider wrote on complaint';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select add_complaint_message(current_setting('test.cid')::uuid, 'نعتذر، سنراجع الطلب');
select set_complaint_status(current_setting('test.cid')::uuid, 'resolved', 'تم الاسترداد');
do $$ begin
  if (select status from complaints where id = current_setting('test.cid')::uuid) <> 'resolved' then raise exception 'FAIL resolve'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.role', 'service_role', false);
do $$ declare r jsonb; begin
  if (select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000c' and data->>'type' = 'complaint') < 2 then raise exception 'FAIL complaint notifications'; end if;
  r := whatsapp_inbound('966501234567', 'لدي مشكلة في الدفع', 'wamid.1');
  if not (r->>'new')::boolean then raise exception 'FAIL wa new %', r; end if;
  if (select user_id from complaints where number = (r->>'number')::bigint) <> '00000000-0000-0000-0000-0000000000e1' then raise exception 'FAIL wa user match'; end if;
  r := whatsapp_inbound('966501234567', 'تفاصيل إضافية', 'wamid.2');
  if (r->>'new')::boolean then raise exception 'FAIL wa should append %', r; end if;
  r := whatsapp_inbound('966501234567', 'تفاصيل إضافية', 'wamid.2');
  if not coalesce((r->>'duplicate')::boolean, false) then raise exception 'FAIL wa dedupe %', r; end if;
  if (select count(*) from complaint_messages m join complaints c on c.id = m.complaint_id where c.whatsapp_phone = '+966501234567') <> 3 then
    raise exception 'FAIL wa message count';
  end if;
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin perform whatsapp_inbound('966501234567', 'x', 'wamid.3'); raise exception 'FAIL user called whatsapp_inbound';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  raise notice 'ok 14: complaints + whatsapp';
end $$;

-- 15. fulfilled-dream stories: share -> review -> public; reads once per reader; favorites; privacy
reset role;
revoke select on public.fulfilled_stories from anon, authenticated;
grant select (id, order_id, mofaser_id, dream_text, interpretation, fulfillment, status,
              reads_count, favorites_count, created_at, updated_at, published_at)
  on public.fulfilled_stories to anon, authenticated;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare sid uuid; begin
  begin perform share_fulfilled_story('00000000-0000-0000-0000-0000000000f2', 'رأيت أني أمشي في حديقة', null, 'لم تتحقق بعد هذه'); raise exception 'FAIL shared unfulfilled order';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  sid := share_fulfilled_story('00000000-0000-0000-0000-0000000000f1', 'رأيت أني أطير فوق البحر، كلمني 0551234567',
                               'علو شأن وتيسير', 'بعد شهر حصلت على ترقية في عملي والحمد لله');
  if (select status from fulfilled_stories where id = sid) <> 'pending' then raise exception 'FAIL story pending'; end if;
  if (select dream_text from fulfilled_stories where id = sid) like '%0551234567%' then raise exception 'FAIL story not masked'; end if;
  update fulfilled_stories set status = 'approved' where id = sid;  -- no update policy: no effect
  if (select status from fulfilled_stories where id = sid) <> 'pending' then raise exception 'FAIL user approved own story'; end if;
  perform set_config('test.sid', sid::text, false);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from fulfilled_stories) then raise exception 'FAIL pending story visible'; end if;
  begin perform review_fulfilled_story(current_setting('test.sid')::uuid, true); raise exception 'FAIL non-admin approved';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select review_fulfilled_story(current_setting('test.sid')::uuid, true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ declare sid uuid := current_setting('test.sid')::uuid; begin
  if not exists (select 1 from fulfilled_stories where id = sid and status = 'approved') then raise exception 'FAIL approved story hidden'; end if;
  begin perform user_id from fulfilled_stories where id = sid; raise exception 'FAIL dreamer id readable';
  exception when insufficient_privilege then null; end;
  perform record_story_read(sid);
  perform record_story_read(sid);
  insert into story_favorites (story_id, user_id) values (sid, auth.uid());
  if (select reads_count from fulfilled_stories where id = sid) <> 1 then raise exception 'FAIL reads_count'; end if;
  if (select favorites_count from fulfilled_stories where id = sid) <> 1 then raise exception 'FAIL favorites_count'; end if;
  begin insert into story_favorites (story_id, user_id) values (sid, '00000000-0000-0000-0000-00000000000c'); raise exception 'FAIL favorited as someone else';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  delete from story_favorites where story_id = sid and user_id = auth.uid();
  if (select favorites_count from fulfilled_stories where id = sid) <> 0 then raise exception 'FAIL unfavorite'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare sid uuid := current_setting('test.sid')::uuid; begin
  perform record_story_read(sid); -- own story: not counted
  if (select reads_count from fulfilled_stories where id = sid) <> 1 then raise exception 'FAIL own read counted'; end if;
  perform share_fulfilled_story('00000000-0000-0000-0000-0000000000f1', 'رأيت أني أطير فوق البحر', null, 'تعديل: حصلت على ترقية بعد شهر');
  if (select status from fulfilled_stories where id = sid) <> 'pending' then raise exception 'FAIL edit should go back to review'; end if;
  perform delete_my_story(sid);
  if exists (select 1 from fulfilled_stories where id = sid) then raise exception 'FAIL withdraw'; end if;
  raise notice 'ok 15: fulfilled stories';
end $$;
-- 16. interpreter matching: available mofaser with an active service is suggested with a response time
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select refresh_response_times();  -- suggestions read the nightly value
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare r record; begin
  select * into r from suggest_mofasers(3) limit 1;
  if r.id is distinct from '00000000-0000-0000-0000-00000000000b'::uuid then raise exception 'FAIL suggestion missing'; end if;
  if r.response_minutes is null or r.score <= 0 then raise exception 'FAIL suggestion score/response'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if exists (select 1 from suggest_mofasers(3) where id = auth.uid()) then raise exception 'FAIL suggested to self'; end if;
  update profiles set is_available = false where id = auth.uid();
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if exists (select 1 from suggest_mofasers(3)) then raise exception 'FAIL unavailable suggested'; end if;
  raise notice 'ok 16: interpreter matching';
end $$;
-- 17. nightly response time: computed by SQL, not editable by the interpreter
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false); -- like pg_cron: no JWT
select refresh_response_times();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if (select avg_response_minutes from profiles where id = auth.uid()) is null then raise exception 'FAIL response time not computed'; end if;
  begin
    update profiles set avg_response_minutes = 1 where id = auth.uid();
    raise exception 'FAIL mofaser changed response time';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'ok 17: nightly response time';
end $$;
-- 18. call slots: interpreter publishes times, dreamer with a voice_call order books one
reset role;
select set_config('request.jwt.claim.role', 'service_role', false);
insert into orders (id, user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status)
select '00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-00000000000c', mofaser_id, id, kind, 'رأيت أني أتكلم مع شيخ', 9000, 'SAR', 20, 1800, 7200, 'paid'
  from services where kind = 'voice_call';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
insert into call_slots (id, mofaser_id, starts_at) values
  ('00000000-0000-0000-0000-0000000000a1', auth.uid(), now() + interval '1 day'),
  ('00000000-0000-0000-0000-0000000000a2', auth.uid(), now() + interval '2 days');
do $$ begin
  begin
    insert into call_slots (mofaser_id, starts_at) values (auth.uid(), now() - interval '1 hour');
    raise exception 'FAIL past slot accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if (select count(*) from call_slots) <> 2 then raise exception 'FAIL open slots not public'; end if;
  begin
    perform book_call_slot('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1');
    raise exception 'FAIL booked on someone else''s order';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    insert into call_slots (mofaser_id, starts_at) values (auth.uid(), now() + interval '1 day');
    raise exception 'FAIL non-mofaser added slot';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  perform book_call_slot('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1');
  perform book_call_slot('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a2'); -- reschedule
  if (select id from call_slots where order_id = '00000000-0000-0000-0000-0000000000f9') <> '00000000-0000-0000-0000-0000000000a2'
    then raise exception 'FAIL reschedule'; end if;
  if (select order_id from call_slots where id = '00000000-0000-0000-0000-0000000000a1') is not null then raise exception 'FAIL old slot not released'; end if;
  begin
    perform book_call_slot('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1');
    raise exception 'FAIL text order booked a call';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from call_slots where order_id is not null) then raise exception 'FAIL booked slot visible to outsider'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  delete from call_slots where id = '00000000-0000-0000-0000-0000000000a2';
  if not exists (select 1 from call_slots where id = '00000000-0000-0000-0000-0000000000a2') then raise exception 'FAIL booked slot deleted'; end if;
  if not exists (select 1 from notifications where user_id = auth.uid() and title = 'تم حجز موعد مكالمة') then raise exception 'FAIL no booking notification'; end if;
  raise notice 'ok 18: call slots';
end $$;
-- 19. security hardening: membership can't be moved, follows can't be re-pointed,
--     applications can't self-approve, cron jobs aren't callable through the API
reset role;
insert into conversations (id, kind) values ('00000000-0000-0000-0000-0000000000c9', 'support');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
do $$ begin
  begin
    update conversation_members set conversation_id = '00000000-0000-0000-0000-0000000000c9'
     where user_id = auth.uid() and conversation_id = '00000000-0000-0000-0000-0000000000c1';
    raise exception 'FAIL moved membership into another conversation';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update conversation_members set muted = true where user_id = auth.uid() and conversation_id = '00000000-0000-0000-0000-0000000000c1';
  begin
    update follows set mofaser_id = '00000000-0000-0000-0000-00000000000a' where follower_id = auth.uid();
    if found then raise exception 'FAIL re-pointed a follow'; end if;
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into mofaser_applications (user_id, bio, status) values (auth.uid(), 'x', 'approved');
  if exists (select 1 from mofaser_applications where user_id = auth.uid() and status <> 'pending') then
    raise exception 'FAIL self-approved application';
  end if;
  if has_function_privilege('authenticated', 'public.housekeeping()', 'execute')
     or has_function_privilege('anon', 'public.housekeeping()', 'execute') then
    raise exception 'FAIL housekeeping callable by clients';
  end if;
  raise notice 'ok 19: security hardening';
end $$;
-- 20. complaint SLA: unanswered 24h -> escalated once, admin reply clears it; stats admin-only
reset role;
do $$ declare cid uuid; n int; begin
  insert into complaints (user_id, category, subject) values ('00000000-0000-0000-0000-00000000000c', 'other', 'sla test') returning id into cid;
  insert into complaint_messages (complaint_id, sender, author_id, body, created_at)
  values (cid, 'user', '00000000-0000-0000-0000-00000000000c', 'no reply yet', now() - interval '25 hours');
  perform set_config('test.sla', cid::text, false);
  n := escalate_stale_complaints();
  if (select escalated_at from complaints where id = cid) is null then raise exception 'FAIL not escalated'; end if;
  if escalate_stale_complaints() <> 0 then raise exception 'FAIL escalated twice'; end if;
  if not exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-00000000000a' and data->>'escalated' = 'true') then
    raise exception 'FAIL admin not notified of escalation';
  end if;
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin perform complaint_stats(); raise exception 'FAIL user read complaint stats';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform escalate_stale_complaints(); raise exception 'FAIL user ran escalation';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare s jsonb; begin
  s := complaint_stats();
  if (s->>'escalated')::int < 1 then raise exception 'FAIL stats escalated %', s; end if;
  perform add_complaint_message(current_setting('test.sla')::uuid, 'we are on it');
  if (select escalated_at from complaints where id = current_setting('test.sla')::uuid) is not null then raise exception 'FAIL reply kept escalation'; end if;
  if (complaint_stats()->>'avg_first_reply_hours') is null then raise exception 'FAIL avg first reply'; end if;
  raise notice 'ok 20: complaint SLA + stats';
end $$;
-- 21. notification language: English users get system texts in English; user text untouched
reset role;
do $$ declare cid uuid; n record; begin
  update profiles set locale = 'en' where id = '00000000-0000-0000-0000-00000000000c';
  insert into notifications (user_id, title, body) values ('00000000-0000-0000-0000-00000000000c', 'وصل تفسير رؤياك', 'اضغط لقراءة التفسير') returning title, body into n;
  if n.title <> 'Your dream interpretation arrived' or n.body <> 'Tap to read the interpretation' then raise exception 'FAIL en fixed %', n; end if;
  insert into notifications (user_id, title, body) values ('00000000-0000-0000-0000-00000000000c', 'الشكوى #42', E'حالة الشكوى #42: تم الحل\nشكرًا') returning title, body into n;
  if n.title <> 'Complaint #42' or n.body <> E'Complaint #42 status: resolved\nشكرًا' then raise exception 'FAIL en complaint %', n; end if;
  insert into notifications (user_id, title, body) values ('00000000-0000-0000-0000-00000000000c', 'أحمد', 'وصل تفسير رؤياك يا صديقي') returning title, body into n;
  if n.title <> 'أحمد' or n.body <> 'وصل تفسير رؤياك يا صديقي' then raise exception 'FAIL user text changed %', n; end if;
  update profiles set locale = 'ar' where id = '00000000-0000-0000-0000-00000000000c';
  insert into notifications (user_id, title, body) values ('00000000-0000-0000-0000-00000000000c', 'وصل تفسير رؤياك', '') returning title, body into n;
  if n.title <> 'وصل تفسير رؤياك' then raise exception 'FAIL ar changed %', n; end if;
  delete from notifications where user_id = '00000000-0000-0000-0000-00000000000c' and data = '{}' and created_at > now() - interval '1 minute';
  raise notice 'ok 21: notification language';
end $$;
-- 22. daily free quota: cap enforced (also for service role), counts reset at Makkah midnight
reset role;
do $$ declare mid uuid; sid uuid; i int; begin
  select mofaser_id, id into mid, sid from services where kind = 'text' limit 1;
  update profiles set daily_free_quota = 2 where id = mid;
  perform set_config('test.fq', mid::text, false);
  delete from orders where mofaser_id = mid and payment_method = 'free' and created_at >= makkah_day_start();
  if free_quota_left(mid) <> 2 then raise exception 'FAIL quota left start'; end if;
  for i in 1..2 loop
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
    values ('00000000-0000-0000-0000-00000000000c', mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'free');
  end loop;
  if free_quota_left(mid) <> 0 then raise exception 'FAIL quota left after 2'; end if;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
    values ('00000000-0000-0000-0000-00000000000c', mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'free');
    raise exception 'FAIL free order over quota';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'free_quota_reached' then raise exception 'FAIL wrong quota error %', sqlerrm; end if;
  end;
  -- yesterday's free orders do not count
  update orders set created_at = makkah_day_start() - interval '1 minute' where mofaser_id = mid and payment_method = 'free' and created_at >= makkah_day_start();
  if free_quota_left(mid) <> 2 then raise exception 'FAIL quota did not reset'; end if;
  if makkah_day_start() > now() or makkah_day_start() <= now() - interval '1 day' then raise exception 'FAIL makkah day start'; end if;
  update profiles set daily_free_quota = null where id = mid;
  if free_quota_left(mid) is not null then raise exception 'FAIL unlimited quota'; end if;
  if has_function_privilege('anon', 'public.free_quota_left(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.free_orders_today(uuid)', 'execute') then
    raise exception 'FAIL quota functions exposed';
  end if;
end $$;
set role authenticated;
select pg_temp.as_user(current_setting('test.fq'));
do $$ begin
  update profiles set daily_free_quota = 5 where id = auth.uid();
  if (select daily_free_quota from profiles where id = auth.uid()) <> 5 then raise exception 'FAIL interpreter set quota'; end if;
  begin update profiles set daily_free_quota = 0 where id = auth.uid(); raise exception 'FAIL quota 0 allowed';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if free_quota_left(auth.uid()) <> 5 then raise exception 'FAIL rpc as user'; end if;
  update profiles set daily_free_quota = null where id = auth.uid();
  raise notice 'ok 22: daily free quota';
end $$;
-- 23. question bundles: credits granted only after the bundle order is answered,
--     redeemed one at a time, returned on refund, revoked if the bundle is refunded
reset role;
do $$ declare mid uuid; sid uuid; src uuid; o2 uuid; o3 uuid; cid uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; begin
  select mofaser_id into mid from services where kind = 'text' limit 1;
  perform set_config('request.jwt.claim.role', 'service_role', false);
  insert into services (mofaser_id, kind, title, price_cents, bundle_size) values (mid, 'text', 'bundle', 9000, 3) returning id into sid;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, status)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 9000, 'SAR', 20, 1800, 7200, 'card', 'pending_payment') returning id into src;
  -- no credit before the bundle order is answered
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'credit');
    raise exception 'FAIL credit before answer';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'no_bundle_credit' then raise exception 'FAIL wrong error %', sqlerrm; end if;
  end;
  update orders set status = 'paid' where id = src;
  update orders set status = 'answered' where id = src;
  update orders set status = 'completed' where id = src;
  select id into cid from bundle_credits where source_order_id = src;
  if (select remaining from bundle_credits where id = cid) <> 2 then raise exception 'FAIL credits granted'; end if;
  if (select count(*) from bundle_credits where source_order_id = src) <> 1 then raise exception 'FAIL credits granted twice'; end if;
  -- redeem: price forced to 0 even if the caller sends a price
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 5000, 'SAR', 20, 1000, 4000, 'credit') returning id into o2;
  if (select price_cents + mofaser_earnings_cents from orders where id = o2) <> 0 or (select bundle_credit_id from orders where id = o2) <> cid then
    raise exception 'FAIL credit order priced';
  end if;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'credit') returning id into o3;
  if (select remaining from bundle_credits where id = cid) <> 0 then raise exception 'FAIL credits used'; end if;
  -- a credit order never grants new credits; its refund returns the credit
  update orders set status = 'answered' where id = o2;
  if (select count(*) from bundle_credits where user_id = u and service_id = sid) <> 1 then raise exception 'FAIL credit order granted credits'; end if;
  update orders set status = 'refunded' where id = o3;
  if (select remaining from bundle_credits where id = cid) <> 1 then raise exception 'FAIL credit not returned'; end if;
  -- feature switch blocks redeeming
  update app_settings set feature_bundles = false where id = 1;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'credit');
    raise exception 'FAIL credit with feature off';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update app_settings set feature_bundles = true where id = 1;
  -- refunding the bundle order revokes unused credits
  update orders set status = 'refunded' where id = src;
  if (select remaining from bundle_credits where id = cid) <> 0 or not (select revoked from bundle_credits where id = cid) then raise exception 'FAIL bundle revoke'; end if;
  update orders set status = 'refunded' where id = o2;
  if (select remaining from bundle_credits where id = cid) <> 0 then raise exception 'FAIL revoked credit returned'; end if;
  perform set_config('test.bu', sid::text, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if (select count(*) from bundle_credits where service_id = current_setting('test.bu')::uuid) <> 1 then raise exception 'FAIL dreamer cannot see own credits'; end if;
  update bundle_credits set remaining = 10, revoked = false;
  if exists (select 1 from bundle_credits where remaining = 10) then raise exception 'FAIL dreamer edited credits'; end if;
  begin
    insert into bundle_credits (user_id, mofaser_id, service_id, source_order_id, total, remaining)
    select user_id, mofaser_id, service_id, id, 5, 5 from orders where user_id = auth.uid() limit 1;
    raise exception 'FAIL dreamer created credits';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
set role authenticated;
do $$ begin
  if exists (select 1 from bundle_credits) then raise exception 'FAIL stranger sees credits'; end if;
  raise notice 'ok 23: question bundles';
end $$;
-- 24. release audit: anonymous to the interpreter, bundle size fixed at purchase,
--     in-progress SLA, push token handover, avatar guard
reset role;
update orders set is_anonymous = true where id = '00000000-0000-0000-0000-0000000000f1';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if exists (select 1 from my_conversations() where id = '00000000-0000-0000-0000-0000000000c1' and (other_name is not null or other_id is not null)) then
    raise exception 'FAIL anonymous dreamer named in chat list'; end if;
  if exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000c') then raise exception 'FAIL anonymous dreamer profile readable'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if not exists (select 1 from my_conversations() where id = '00000000-0000-0000-0000-0000000000c1' and other_name is not null) then
    raise exception 'FAIL dreamer should see interpreter name'; end if;
  begin update profiles set avatar_url = 'https://tracker.example/p.png' where id = auth.uid(); raise exception 'FAIL avatar url set';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform claim_push_token('ExponentPushToken[shared]', 'ios');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select claim_push_token('ExponentPushToken[shared]', 'ios');
reset role;
do $$ declare sid uuid := current_setting('test.bu')::uuid; oid uuid; begin
  if (select user_id from push_tokens where token = 'ExponentPushToken[shared]') <> '00000000-0000-0000-0000-00000000000d' then
    raise exception 'FAIL push token not handed over'; end if;
  -- bundle size is captured on the order; later service edits don't change it
  perform set_config('request.jwt.claim.role', 'service_role', false);
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, status)
  select '00000000-0000-0000-0000-00000000000d', s.mofaser_id, s.id, 'text', 'رأيت أني أطير فوق البحر', s.price_cents, 'SAR', 20, 0, 0, 'card', 'paid'
    from services s where s.id = sid returning id into oid;
  if (select bundle_size from orders where id = oid) is distinct from (select bundle_size from services where id = sid)
     or (select bundle_size from orders where id = oid) < 2 then raise exception 'FAIL bundle size not captured'; end if;
  update services set bundle_size = 1 where id = sid;
  update orders set status = 'answered', answered_at = now() where id = oid;
  if (select total from bundle_credits where source_order_id = oid) is distinct from (select bundle_size - 1 from orders where id = oid) then
    raise exception 'FAIL bundle credits changed by service edit'; end if;
  -- interpreter said "hi" and never answered: refunded 48h after the deadline
  update orders set status = 'in_progress', due_at = now() - interval '3 days' where id = '00000000-0000-0000-0000-0000000000f1';
  perform housekeeping();
  if (select status from orders where id = '00000000-0000-0000-0000-0000000000f1') <> 'refund_pending' then raise exception 'FAIL in-progress SLA'; end if;
  raise notice 'ok 24: release audit';
end $$;
-- 25. admin policies + audit follow-ups
-- 25a. activate_order: one transaction, idempotent, service only
reset role;
do $$ declare oid uuid; conv uuid; again uuid; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, dreamer_context, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
  select '00000000-0000-0000-0000-00000000000d', s.mofaser_id, s.id, 'voice_call', 'رأيت أني في بستان أخضر', '{"gender": "أنثى", "empty": ""}', 9000, 'SAR', 20, 1800, 7200, 'card'
    from services s where s.kind = 'voice_call' and s.mofaser_id = '00000000-0000-0000-0000-00000000000b' limit 1 returning id into oid;
  conv := activate_order(oid);
  again := activate_order(oid);
  if conv is null or again is distinct from conv then raise exception 'FAIL activate_order not idempotent'; end if;
  if (select status from orders where id = oid) <> 'paid' or (select conversation_id from orders where id = oid) <> conv
     or (select due_at - paid_at from orders o where id = oid) <> make_interval(hours => (select sla_hours from services s join orders o on o.service_id = s.id where o.id = oid)) then
    raise exception 'FAIL activate_order status/due_at'; end if;
  if (select count(*) from conversation_members where conversation_id = conv) <> 2 then raise exception 'FAIL members'; end if;
  if (select count(*) from messages where conversation_id = conv and kind = 'system' and body like '%بستان%' and body like '%• gender: أنثى%' and body not like '%empty%') <> 1 then
    raise exception 'FAIL dream system message'; end if;
  if (select count(*) from ledger_entries where order_id = oid) <> 2 then raise exception 'FAIL ledger rows'; end if;
  if (select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000b' and data ->> 'order_id' = oid::text) <> 1 then
    raise exception 'FAIL new-order notification'; end if;
  perform set_config('test.o25', oid::text, false);
  perform set_config('test.c25', conv::text, false);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
set role authenticated;
do $$ begin
  begin perform activate_order(current_setting('test.o25')::uuid); raise exception 'FAIL client activated order';
  exception when insufficient_privilege then null; end;
  begin perform bundle_refund_cents(current_setting('test.o25')::uuid); raise exception 'FAIL client read refund amount';
  exception when insufficient_privilege then null; end;
  begin perform start_call_session(current_setting('test.c25')::uuid, 15); raise exception 'FAIL client opened call session';
  exception when insufficient_privilege then null; end;
end $$;
-- 25b. chat pushes collapse into one unread notification per chat (10 min window)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into messages (conversation_id, body) values (current_setting('test.c25')::uuid, 'أهلاً بك');
insert into messages (conversation_id, body) values (current_setting('test.c25')::uuid, 'سأرسل التفسير قريباً');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ declare before int; begin
  if (select count(*) from notifications where data ->> 'type' = 'message' and data ->> 'conversation_id' = current_setting('test.c25')) <> 1
     or (select body from notifications where data ->> 'type' = 'message' and data ->> 'conversation_id' = current_setting('test.c25')) <> 'سأرسل التفسير قريباً' then
    raise exception 'FAIL chat notifications not collapsed'; end if;
  before := (my_unread_counts() ->> 'notifications')::int;
  update notifications set read_at = now() where data ->> 'type' = 'message' and data ->> 'conversation_id' = current_setting('test.c25');
  if (my_unread_counts() ->> 'notifications')::int <> before - 1 then raise exception 'FAIL unread counts'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into messages (conversation_id, body) values (current_setting('test.c25')::uuid, 'رسالة بعد القراءة');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if (select count(*) from notifications where data ->> 'type' = 'message' and data ->> 'conversation_id' = current_setting('test.c25')) <> 2 then
    raise exception 'FAIL new notification after read'; end if;
end $$;
-- 25c. column privacy on profiles
do $$ begin
  begin perform stripe_account_id from profiles where id = auth.uid(); raise exception 'FAIL stripe_account_id readable';
  exception when insufficient_privilege then null; end;
  begin perform commission_override from profiles limit 1; raise exception 'FAIL commission_override readable';
  exception when insufficient_privilege then null; end;
  begin perform * from profiles limit 1; raise exception 'FAIL select * on profiles';
  exception when insufficient_privilege then null; end;
  if (select display_name from profiles where id = '00000000-0000-0000-0000-00000000000b') is null then raise exception 'FAIL normal profile read'; end if;
  if (my_payout_status() ->> 'connected')::boolean then raise exception 'FAIL payout status'; end if;
  begin perform admin_commission_overrides(array[auth.uid()]); raise exception 'FAIL non-admin read overrides';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update profiles set display_name = 'Dalia' where id = auth.uid();
end $$;
reset role;
set role anon;
do $$ begin
  begin perform stripe_account_id from profiles limit 1; raise exception 'FAIL anon reads stripe_account_id';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.role', 'service_role', false);
update profiles set commission_override = 12.5, stripe_account_id = 'acct_test' where id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin
  if not (my_payout_status() ->> 'connected')::boolean then raise exception 'FAIL own payout status'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  if (select commission_override from admin_commission_overrides(array['00000000-0000-0000-0000-00000000000b'::uuid])) <> 12.5 then
    raise exception 'FAIL admin overrides'; end if;
end $$;
-- 25d. broadcasts: one RPC, silent inbox rows, admin only
do $$ declare n int; begin
  n := admin_broadcast('users', '  تحديث  ', 'نسخة جديدة متاحة');
  if n <> (select count(*) from profiles where role = 'user') or n = 0 then raise exception 'FAIL broadcast recipients %', n; end if;
  if (select recipients from broadcasts order by created_at desc limit 1) <> n then raise exception 'FAIL broadcast row'; end if;
  if admin_broadcast(null, 'لك', 'رسالة خاصة', '00000000-0000-0000-0000-00000000000c') <> 1 then raise exception 'FAIL targeted broadcast'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from notifications where data ->> 'type' = 'broadcast' and coalesce(data ->> 'silent', '') <> 'true') then
    raise exception 'FAIL broadcast rows not silent'; end if;
  if (select count(*) from notifications where title = 'تحديث' and body = 'نسخة جديدة متاحة') <> (select count(*) from profiles where role = 'user') then
    raise exception 'FAIL broadcast inbox'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
do $$ begin
  begin perform admin_broadcast('all', 'x', 'y'); raise exception 'FAIL non-admin broadcast';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- 25e. complaint replies: admins notified once per 10 min; 30 user messages a day
reset role;
insert into complaints (id, user_id, subject, created_at) values ('00000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-00000000000c', 'تأخر', now() - interval '1 hour');
set role authenticated;
select add_complaint_message('00000000-0000-0000-0000-0000000000e5', 'أي جديد؟');
select add_complaint_message('00000000-0000-0000-0000-0000000000e5', 'أرجو الرد');
reset role;
do $$ begin
  if (select count(*) from notifications where data ->> 'complaint_id' = '00000000-0000-0000-0000-0000000000e5')
     <> (select count(*) from profiles where role = 'admin') then raise exception 'FAIL complaint reply notifications not throttled'; end if;
  insert into complaint_messages (complaint_id, sender, author_id, body)
  select '00000000-0000-0000-0000-0000000000e5', 'user', '00000000-0000-0000-0000-00000000000c', 'x' from generate_series(1, 30);
end $$;
set role authenticated;
do $$ begin
  begin perform add_complaint_message('00000000-0000-0000-0000-0000000000e5', 'رسالة 31'); raise exception 'FAIL complaint message cap';
  exception when others then if sqlerrm <> 'too_many_messages' then raise; end if; end;
end $$;
-- 25f. support tickets: at most 5 open per user, subject trimmed
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ declare i int; conv uuid; begin
  for i in 1..6 loop
    begin
      conv := open_support_ticket(repeat('س', 300), 'مساعدة');
      if length((select subject from conversations where id = conv)) <> 160 then raise exception 'FAIL subject not trimmed'; end if;
    exception when others then
      if sqlerrm <> 'too_many_open_tickets' then raise; end if;
      if (select count(*) from conversations where kind = 'support' and created_by = auth.uid() and is_open) <> 5 then
        raise exception 'FAIL ticket cap at wrong count'; end if;
      exit;
    end;
    if i = 6 then raise exception 'FAIL sixth open ticket allowed'; end if;
  end loop;
end $$;
-- 25g. offers: daily cap + expiry checked in SQL
reset role;
do $$ declare used int; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  select count(*) into used from offers where mofaser_id = '00000000-0000-0000-0000-00000000000b' and created_at > now() - interval '24 hours';
  update app_settings set max_offers_per_day = used + 1 where id = 1;
  insert into offers (mofaser_id, title, body, expires_at) values ('00000000-0000-0000-0000-00000000000b', 'عرض', 'خصم', now() + interval '3 days');
  begin
    insert into offers (mofaser_id, title, body) values ('00000000-0000-0000-0000-00000000000b', 'عرض 2', 'خصم');
    raise exception 'FAIL offer cap';
  exception when others then if sqlerrm <> 'daily_offer_limit' then raise; end if; end;
  update app_settings set max_offers_per_day = used + 5 where id = 1;
  begin
    insert into offers (mofaser_id, title, body, expires_at) values ('00000000-0000-0000-0000-00000000000b', 'عرض', 'خصم', now() + interval '40 days');
    raise exception 'FAIL far expiry';
  exception when others then if sqlerrm <> 'invalid_expiry' then raise; end if; end;
  update app_settings set max_offers_per_day = 2 where id = 1;
end $$;
-- 25h. bundle refund mode + SLA grace + call sessions
do $$ declare mid uuid := '00000000-0000-0000-0000-00000000000b'; u uuid := '00000000-0000-0000-0000-00000000000d';
             sid uuid; src uuid; o2 uuid; o3 uuid; s record; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  insert into services (mofaser_id, kind, title, price_cents, bundle_size) values (mid, 'text', 'باقة أربعة', 8000, 4) returning id into sid;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, status)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 8000, 'SAR', 20, 1600, 6400, 'card', 'paid') returning id into src;
  if bundle_refund_cents(src) <> 8000 then raise exception 'FAIL full mode'; end if;
  update app_settings set bundle_refund_mode = 'unused_only' where id = 1;
  if bundle_refund_cents(src) <> 8000 then raise exception 'FAIL unanswered bundle refunds all'; end if;
  update orders set status = 'answered', answered_at = now() where id = src;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'credit') returning id into o2;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'credit') returning id into o3;
  update orders set status = 'cancelled' where id = o3;
  -- used: the bundle order + one live credit order = 2 of 4
  if bundle_refund_cents(src) <> 4000 then raise exception 'FAIL unused share %', bundle_refund_cents(src); end if;
  if bundle_refund_cents(current_setting('test.o25')::uuid) <> 9000 then raise exception 'FAIL non-bundle refund'; end if;
  update app_settings set bundle_refund_mode = 'full' where id = 1;
  begin update app_settings set bundle_refund_mode = 'half' where id = 1; raise exception 'FAIL bad refund mode';
  exception when check_violation then null; end;
  -- partial-refund notice in English
  update profiles set locale = 'en' where id = u;
  insert into notifications (user_id, title, body) values (u, 'تم استرداد المبلغ', 'أعدنا لك قيمة الأسئلة غير المستخدمة من باقتك');
  if (select body from notifications where user_id = u order by id desc limit 1) <> 'We refunded the unused questions of your bundle' then
    raise exception 'FAIL partial refund text'; end if;
  update profiles set locale = 'ar' where id = u;
  -- call sessions: first token opens it, later ones keep the same end
  select * into s from start_call_session(current_setting('test.c25')::uuid, 15);
  if s.ends_at < now() + interval '14 minutes' or s.ends_at > now() + interval '16 minutes' then raise exception 'FAIL call session length'; end if;
  if (select ends_at from start_call_session(current_setting('test.c25')::uuid, 60)) <> s.ends_at then raise exception 'FAIL call session reset'; end if;
  update call_sessions set ends_at = now() - interval '1 minute';
  perform end_overdue_calls();
  -- SLA grace: in-progress orders wait sla_grace_hours after the deadline
  update orders set status = 'in_progress', due_at = now() - interval '72 hours' where id = current_setting('test.o25')::uuid;
  update app_settings set sla_grace_hours = 100 where id = 1;
  perform housekeeping();
  if (select status from orders where id = current_setting('test.o25')::uuid) <> 'in_progress' then raise exception 'FAIL grace hours ignored'; end if;
  update app_settings set sla_grace_hours = 48 where id = 1;
  perform housekeeping();
  if (select status from orders where id = current_setting('test.o25')::uuid) <> 'refund_pending' then raise exception 'FAIL grace refund'; end if;
  raise notice 'ok 25: admin policies + audit follow-ups';
end $$;
reset role;
select housekeeping();
\echo ALL FLOW TESTS PASSED
