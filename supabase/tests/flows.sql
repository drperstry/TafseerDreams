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
-- 28a. AI summary: an opted-in order that becomes paid wakes the ai-summary
--      function once (only with the switch on); not for opted-out orders.
reset role;
create table public._test_http (url text, body jsonb);
create or replace function net.http_post(url text, headers jsonb, body jsonb) returns bigint
language sql as $$ insert into public._test_http values (url, body) returning 1::bigint $$;
create or replace view vault.decrypted_secrets as
  select 'project_url'::text as name, 'https://proj.example'::text as decrypted_secret
  union all select 'service_role_key', 'srk';
do $$ declare sid uuid; mid uuid; o1 uuid; o2 uuid; o3 uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; begin
  if (select feature_ai_summary from app_settings where id = 1) then raise exception 'FAIL ai summary should default off'; end if;
  select id, mofaser_id into sid, mid from services where kind = 'text' and coalesce(bundle_size, 1) = 1 and price_cents > 0 limit 1;
  perform set_config('request.jwt.claim.role', 'service_role', false);
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, ai_summary_opt_in)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'card', true) returning id into o1;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, ai_summary_opt_in)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'card', false) returning id into o2;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, ai_summary_opt_in)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'card', true) returning id into o3;
  -- switch off: no call
  update orders set status = 'paid', paid_at = now() where id = o3;
  if exists (select 1 from _test_http) then raise exception 'FAIL ai summary called with switch off'; end if;
  update app_settings set feature_ai_summary = true where id = 1;
  update orders set status = 'paid', paid_at = now() where id in (o1, o2);
  if (select count(*) from _test_http) <> 1
     or (select body ->> 'order_id' from _test_http) <> o1::text
     or (select url from _test_http) <> 'https://proj.example/functions/v1/ai-summary' then
    raise exception 'FAIL ai summary call %', (select jsonb_agg(to_jsonb(h)) from _test_http h); end if;
  -- moving on (in_progress) and other updates don't call again
  update orders set status = 'in_progress' where id = o1;
  update orders set ai_summary = '- رموز: البحر', ai_summary_at = now() where id = o1;
  if (select count(*) from _test_http) <> 1 then raise exception 'FAIL ai summary called twice'; end if;
  update app_settings set feature_ai_summary = false where id = 1;
  perform set_config('test.ai', o1::text, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
end $$;
-- the interpreter can read it, a stranger cannot; clients can't write it
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin
  if (select ai_summary from orders where id = current_setting('test.ai')::uuid) is null then raise exception 'FAIL interpreter cannot read summary'; end if;
  update orders set ai_summary = 'x' where id = current_setting('test.ai')::uuid;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from orders where id = current_setting('test.ai')::uuid) then raise exception 'FAIL stranger reads summary'; end if;
end $$;
reset role;
do $$ begin
  if (select ai_summary from orders where id = current_setting('test.ai')::uuid) <> '- رموز: البحر' then raise exception 'FAIL client changed summary'; end if;
  raise notice 'ok 28a: ai summary opt-in trigger';
end $$;
drop table public._test_http;
create or replace function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ select 1::bigint $$;
create or replace view vault.decrypted_secrets as select 'x'::text as name, 'y'::text as decrypted_secret where false;
-- 28b. admin analytics: admins only, totals + one series row per day
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
do $$ begin
  perform admin_analytics(7);
  raise exception 'FAIL non-admin analytics';
exception when others then if sqlerrm like 'FAIL%' then raise; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare r jsonb; begin
  r := admin_analytics(7);
  if jsonb_array_length(r -> 'series') <> 7 then raise exception 'FAIL series length %', r -> 'series'; end if;
  if (r ->> 'paid_orders')::int < 2 or (r ->> 'gmv_cents')::int < 6000 then raise exception 'FAIL totals %', r; end if;
  if (select sum((d ->> 'orders')::int) from jsonb_array_elements(r -> 'series') d) <> (r ->> 'paid_orders')::int then
    raise exception 'FAIL series sum %', r; end if;
  if (r ->> 'revenue_cents')::bigint <> (r ->> 'gmv_cents')::bigint - (r ->> 'refunds_cents')::bigint then raise exception 'FAIL revenue'; end if;
  if (r -> 'orders_by_status' ->> 'paid') is null or r ->> 'currency' is null or (r ->> 'new_users')::int < 3 then raise exception 'FAIL fields %', r; end if;
  if jsonb_array_length(admin_analytics(1000) -> 'series') <> 366 then raise exception 'FAIL days clamp'; end if;
  raise notice 'ok 28b: admin analytics';
end $$;
reset role;
-- 30. Web push: endpoint handed over between users, RLS, bad input ignored
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select claim_web_push('https://fcm.googleapis.com/fcm/send/abc', 'B' || repeat('a', 86), repeat('b', 22));
select claim_web_push('http://evil.example/x', 'B' || repeat('a', 86), repeat('b', 22));
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from web_push_subscriptions) then raise exception 'FAIL web push row visible to another user'; end if;
  begin
    insert into web_push_subscriptions (endpoint, user_id, p256dh, auth)
    values ('https://push.example/y', '00000000-0000-0000-0000-00000000000c', 'k', 'a');
    raise exception 'FAIL web push inserted for another user';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform claim_web_push('https://fcm.googleapis.com/fcm/send/abc', 'B' || repeat('c', 86), repeat('d', 22));
  if (select count(*) from web_push_subscriptions) <> 1 then raise exception 'FAIL web push not claimed'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if exists (select 1 from web_push_subscriptions) then raise exception 'FAIL old owner still sees web push row'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
delete from web_push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
set role anon;
do $$ begin
  begin perform claim_web_push('https://push.example/z', 'B' || repeat('a', 86), repeat('b', 22)); raise exception 'FAIL anon claimed web push';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if exists (select 1 from web_push_subscriptions) then raise exception 'FAIL web push left after sign-out / bad input stored'; end if;
  raise notice 'ok 30: web push subscriptions';
end $$;

-- 26. dream symbols: Arabic normalisation, admin-only writes, search (anon too), feature switch
reset role;
grant usage on schema public to anon;
do $$ begin
  if normalize_ar('  أَحْمَـــد  إِيمان آمنة ٱلقمر مكتبةٌ مُصطفى ') <> 'احمد ايمان امنه القمر مكتبه مصطفي' then
    raise exception 'FAIL normalize_ar: %', normalize_ar('  أَحْمَـــد  إِيمان آمنة ٱلقمر مكتبةٌ مُصطفى '); end if;
  if symbol_key('الأَسَد') <> 'اسد' or symbol_key('ألوان') <> 'الوان' or symbol_key('الم') <> 'الم' then raise exception 'FAIL symbol_key'; end if;
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin insert into dream_symbols (name_ar, meaning_ar, published) values ('قمر', 'x', true); raise exception 'FAIL user added symbol';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into dream_symbols (name_ar, name_en, meaning_ar, published) values
  ('الأَسَد', 'Lion', 'نص تجريبي', true), ('أسنان', 'Teeth', 'نص تجريبي', true),
  ('ثُعبان', 'Snake', 'نص تجريبي', true), ('بحر', 'Sea', 'مسودة', false), ('سدرة', null, 'نص تجريبي', true);
do $$ begin
  if (select letter from dream_symbols where name_en = 'Lion') <> 'ا' then raise exception 'FAIL letter'; end if;
  if (select count(*) from search_symbols(null, null)) <> 5 then raise exception 'FAIL admin sees drafts'; end if;
  update dream_symbols set meaning_ar = 'نص معدل' where name_en = 'Sea';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare r record; begin
  update dream_symbols set published = true where name_en = 'Sea';  -- no effect for users
  if exists (select 1 from dream_symbols where name_en = 'Sea') then raise exception 'FAIL draft visible'; end if;
  if (select count(*) from search_symbols(null, 'أ')) <> 2 then raise exception 'FAIL letter filter'; end if;
  select * into r from search_symbols('اسد') limit 1;
  if r.name_en is distinct from 'Lion' then raise exception 'FAIL prefix first: %', r.name_ar; end if;
  if not exists (select 1 from search_symbols('الاسد') where name_en = 'Lion') then raise exception 'FAIL article search'; end if;
  if not exists (select 1 from search_symbols('ثعبان') where name_en = 'Snake') then raise exception 'FAIL tashkeel search'; end if;
  if not exists (select 1 from search_symbols('teeth') where name_en = 'Teeth') then raise exception 'FAIL english search'; end if;
  if exists (select 1 from search_symbols('%')) then raise exception 'FAIL like wildcard not escaped'; end if;
  if (select count(*) from search_symbols(null, null, 2, 2)) <> 2 then raise exception 'FAIL paging'; end if;
end $$;
reset role;
update app_settings set feature_symbols = false where id = 1;
set role authenticated;
do $$ begin
  begin perform search_symbols('اسد'); raise exception 'FAIL symbols switch';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if exists (select 1 from dream_symbols) then raise exception 'FAIL symbols readable when off'; end if;
end $$;
reset role;
update app_settings set feature_symbols = true where id = 1;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false);
set role anon;
do $$ begin
  if (select count(*) from search_symbols(null, null)) <> 4 then raise exception 'FAIL anon symbols search'; end if;
  begin insert into dream_symbols (name_ar, meaning_ar) values ('قمر', 'x'); raise exception 'FAIL anon wrote symbol';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  raise notice 'ok 26: dream symbols';
end $$;

-- 27. public feed: interpreter consent, snapshot of the reply (masked), review, privacy, withdraw
reset role;
revoke all on public.public_dreams from anon, authenticated;
grant select (id, order_id, mofaser_id, dream_text, interpretation, status, created_at, updated_at, published_at)
  on public.public_dreams to anon, authenticated;
update orders set status = 'completed', dream_text = 'رأيت أني أطير فوق البحر، كلمني 0551234567'
 where id = '00000000-0000-0000-0000-0000000000f1';
update profiles set allow_public_feed = false where id = '00000000-0000-0000-0000-00000000000b';
update profiles set locale = 'en' where id = '00000000-0000-0000-0000-00000000000c';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin perform share_to_public_feed('00000000-0000-0000-0000-0000000000f1'); raise exception 'FAIL shared without interpreter consent';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'interpreter_opted_out' then raise exception 'FAIL wrong error %', sqlerrm; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update profiles set allow_public_feed = true where id = auth.uid();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  begin perform share_to_public_feed('00000000-0000-0000-0000-0000000000f1'); raise exception 'FAIL shared someone else''s order';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare pid uuid; p record; begin
  pid := share_to_public_feed('00000000-0000-0000-0000-0000000000f1');
  select dream_text, interpretation, status into p from public_dreams where id = pid;
  if p.status <> 'pending' then raise exception 'FAIL post pending'; end if;
  if p.dream_text like '%0551234567%' then raise exception 'FAIL dream not masked'; end if;
  if p.interpretation not like '%الطيران فوق البحر%' then raise exception 'FAIL interpretation snapshot: %', p.interpretation; end if;
  if p.interpretation like '%سؤال متابعة%' then raise exception 'FAIL dreamer text in interpretation'; end if;
  perform set_config('test.pid', pid::text, false);
end $$;
do $$ begin
  begin update public_dreams set status = 'approved' where id = current_setting('test.pid')::uuid; raise exception 'FAIL user could update post';
  exception when insufficient_privilege then null; end;
  if (select status from public_dreams where id = current_setting('test.pid')::uuid) <> 'pending' then raise exception 'FAIL self-approved'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from public_dreams) then raise exception 'FAIL pending post visible'; end if;
  begin perform review_public_dream(current_setting('test.pid')::uuid, true); raise exception 'FAIL non-admin approved';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select review_public_dream(current_setting('test.pid')::uuid, true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ declare pid uuid := current_setting('test.pid')::uuid; begin
  if not exists (select 1 from public_dreams where id = pid and status = 'approved') then raise exception 'FAIL approved post hidden'; end if;
  begin perform user_id from public_dreams where id = pid; raise exception 'FAIL dreamer id readable';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-00000000000c'
                  and title = 'Your dream was published in "Interpreted dreams"') then raise exception 'FAIL english decision notification'; end if;
  if not exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-00000000000b'
                  and title = 'نُشر تفسيرك في «رؤى مفسَّرة»') then raise exception 'FAIL interpreter notification'; end if;
end $$;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false);
set role anon;
do $$ begin
  if not exists (select 1 from public_dreams where status = 'approved') then raise exception 'FAIL anon feed'; end if;
end $$;
reset role;
update profiles set allow_public_feed = false where id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from public_dreams) then raise exception 'FAIL opted-out interpreter post visible'; end if;
end $$;
reset role;
update profiles set allow_public_feed = true where id = '00000000-0000-0000-0000-00000000000b';
update profiles set locale = 'ar' where id = '00000000-0000-0000-0000-00000000000c';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare pid uuid := current_setting('test.pid')::uuid; begin
  perform delete_my_public_dream(pid);
  if exists (select 1 from public_dreams where id = pid) then raise exception 'FAIL withdraw'; end if;
  raise notice 'ok 27: public feed';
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
  begin perform start_call_session(current_setting('test.c25')::uuid, 15, auth.uid()); raise exception 'FAIL client opened call session';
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
  -- call sessions: the first participant waits (no clock), the other one starts the
  -- paid minutes, later tokens keep the same end
  select * into s from start_call_session(current_setting('test.c25')::uuid, 15,
    (select user_id from orders where conversation_id = current_setting('test.c25')::uuid limit 1));
  if s.ends_at is not null then raise exception 'FAIL call clock started before both joined'; end if;
  select * into s from start_call_session(current_setting('test.c25')::uuid, 15,
    (select user_id from orders where conversation_id = current_setting('test.c25')::uuid limit 1));
  if s.ends_at is not null then raise exception 'FAIL same participant started the clock'; end if;
  select * into s from start_call_session(current_setting('test.c25')::uuid, 15,
    (select mofaser_id from orders where conversation_id = current_setting('test.c25')::uuid limit 1));
  if s.ends_at < now() + interval '14 minutes' or s.ends_at > now() + interval '16 minutes' then raise exception 'FAIL call session length'; end if;
  if (select ends_at from start_call_session(current_setting('test.c25')::uuid, 60,
      (select user_id from orders where conversation_id = current_setting('test.c25')::uuid limit 1))) <> s.ends_at then raise exception 'FAIL call session reset'; end if;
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
-- 32. every profiles column except the private ones is readable (column grants)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  perform allow_public_feed from profiles where id = auth.uid();
  begin perform stripe_account_id from profiles limit 1; raise exception 'FAIL stripe_account_id readable';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare missing text; begin
  select string_agg(column_name, ', ') into missing from information_schema.columns c
   where table_schema = 'public' and table_name = 'profiles'
     and column_name not in ('stripe_account_id', 'commission_override')
     and not has_column_privilege('authenticated', 'public.profiles', column_name, 'select');
  if missing is not null then raise exception 'FAIL profile columns not granted: %', missing; end if;
  raise notice 'ok 32: profile column grants';
end $$;
-- 29. speed tiers: interpreter sets tier prices (allowed hours + min price),
--     orders are checked against the tier, due_at follows the tier, SLA refund offers reassign
reset role;
do $$ declare sid uuid; bsid uuid; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  update profiles set is_suspended = false where id = '00000000-0000-0000-0000-00000000000b';
  insert into services (mofaser_id, kind, title, price_cents, sla_hours) values ('00000000-0000-0000-0000-00000000000b', 'text', 'tiered', 3000, 72) returning id into sid;
  insert into services (mofaser_id, kind, title, price_cents, bundle_size) values ('00000000-0000-0000-0000-00000000000b', 'text', 'tier bundle', 9000, 3) returning id into bsid;
  perform set_config('test.ts', sid::text, false);
  perform set_config('test.tsb', bsid::text, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ declare sid uuid := current_setting('test.ts')::uuid; begin
  insert into service_tiers (service_id, hours, price_cents) values (sid, 6, 6000), (sid, 24, 4000);
  begin insert into service_tiers (service_id, hours, price_cents) values (sid, 12, 5000); raise exception 'FAIL hours not allowed';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into service_tiers (service_id, hours, price_cents) values (sid, 48, 100); raise exception 'FAIL tier below min price';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into service_tiers (service_id, hours, price_cents) values (current_setting('test.tsb')::uuid, 6, 6000); raise exception 'FAIL tier on bundle';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into service_tiers (service_id, hours, price_cents)
    select id, 6, 6000 from services where kind = 'voice_call' and mofaser_id = auth.uid() limit 1;
    if found then raise exception 'FAIL tier on voice call'; end if;
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update service_tiers set price_cents = 6500 where service_id = sid and hours = 6;
end $$;
reset role;
update app_settings set feature_speed_tiers = false where id = 1;
set role authenticated;
do $$ begin
  insert into service_tiers (service_id, hours, price_cents) values (current_setting('test.ts')::uuid, 48, 3000);
  raise exception 'FAIL tier with feature off';
exception when others then if sqlerrm like 'FAIL%' then raise; end if;
end $$;
reset role;
update app_settings set feature_speed_tiers = true where id = 1;
-- dreamer reads tiers, cannot write them; a stranger interpreter cannot either
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare sid uuid := current_setting('test.ts')::uuid; begin
  if (select count(*) from service_tiers where service_id = sid) <> 2 then raise exception 'FAIL dreamer reads tiers'; end if;
  update service_tiers set price_cents = 600 where service_id = sid;
  if exists (select 1 from service_tiers where price_cents = 600) then raise exception 'FAIL dreamer edited tier'; end if;
  begin insert into service_tiers (service_id, hours, price_cents) values (sid, 48, 3000); raise exception 'FAIL dreamer created tier';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
do $$ declare sid uuid := current_setting('test.ts')::uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; mid uuid := '00000000-0000-0000-0000-00000000000b'; o uuid; d timestamptz; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  -- tier price can't be exceeded, unknown tier / credit / free rejected
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, tier_hours)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 9000, 'SAR', 20, 1800, 7200, 'card', 6);
    raise exception 'FAIL tier overpriced';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'tier_unavailable' then raise exception 'FAIL wrong error %', sqlerrm; end if; end;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, tier_hours)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'card', 48);
    raise exception 'FAIL missing tier';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, tier_hours)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 0, 'SAR', 20, 0, 0, 'free', 6);
    raise exception 'FAIL free tier';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  -- a valid 6h tier order: due in 6h (service SLA is 72h)
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, tier_hours)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 6500, 'SAR', 20, 1300, 5200, 'card', 6) returning id into o;
  perform activate_order(o);
  select due_at into d from orders where id = o;
  if d < now() + interval '5 hours 59 minutes' or d > now() + interval '6 hours 1 minute' then raise exception 'FAIL tier due_at %', d; end if;
  -- missed deadline -> refund_pending -> refunded: dreamer is offered to resend
  update orders set due_at = now() - interval '1 minute' where id = o;
  perform housekeeping();
  if (select status from orders where id = o) <> 'refund_pending' then raise exception 'FAIL tier SLA'; end if;
  update orders set status = 'refunded' where id = o;
  if not exists (select 1 from notifications where user_id = u and data ->> 'type' = 'reassign' and data ->> 'order_id' = o::text) then
    raise exception 'FAIL reassign notification'; end if;
  -- admin can restrict the allowed hours; bad values rejected
  update app_settings set speed_tier_hours = '{24,48}' where id = 1;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, tier_hours)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 6500, 'SAR', 20, 1300, 5200, 'card', 6);
    raise exception 'FAIL tier hours no longer allowed';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin update app_settings set speed_tier_hours = '{0}' where id = 1; raise exception 'FAIL bad tier hours';
  exception when check_violation then null; end;
  update app_settings set speed_tier_hours = '{6,24,48}' where id = 1;
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  raise notice 'ok 29: speed tiers';
end $$;
-- 31. Mada / Moyasar: switch, payment_method 'mada', provider columns
do $$ declare mid uuid := '00000000-0000-0000-0000-00000000000b'; u uuid := '00000000-0000-0000-0000-00000000000d';
             sid uuid; om uuid; oc uuid; ob uuid; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  if (select feature_mada from app_settings where id = 1) then raise exception 'FAIL mada should default off'; end if;
  insert into services (mofaser_id, kind, title, price_cents) values (mid, 'text', 'تفسير مدى', 5000) returning id into sid;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 5000, 'SAR', 20, 1000, 4000, 'mada');
    raise exception 'FAIL mada while switched off';
  exception when others then if sqlerrm <> 'feature disabled: mada' then raise; end if; end;
  update app_settings set feature_mada = true where id = 1;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method, payment_provider)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 5000, 'SAR', 20, 1000, 4000, 'mada', 'stripe') returning id into om;
  if (select payment_provider from orders where id = om) <> 'moyasar' then raise exception 'FAIL mada provider'; end if;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 5000, 'SAR', 20, 1000, 4000, 'card') returning id into oc;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
  values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 5000, 'SAR', 20, 1000, 4000, 'bank_transfer') returning id into ob;
  if (select payment_provider from orders where id = oc) <> 'stripe' or (select payment_provider from orders where id = ob) <> 'bank' then
    raise exception 'FAIL provider from method'; end if;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
    values (u, mid, sid, 'text', 'رأيت أني أطير فوق البحر', 5000, 'SAR', 20, 1000, 4000, 'paypal');
    raise exception 'FAIL unknown payment method';
  exception when check_violation then null; end;
  -- invoice id: written once, then locked; unique per provider
  update orders set provider_payment_id = 'inv_31' where id = om;
  begin update orders set provider_payment_id = 'inv_other' where id = om; raise exception 'FAIL invoice id changed';
  exception when others then if sqlerrm <> 'provider_payment_id_locked' then raise; end if; end;
  begin update orders set payment_provider = 'stripe' where id = om; raise exception 'FAIL provider changed';
  exception when others then if sqlerrm <> 'provider_payment_id_locked' then raise; end if; end;
  -- activation + bundle credit path accept mada like a card
  perform activate_order(om);
  if (select status from orders where id = om) <> 'paid' then raise exception 'FAIL mada activation'; end if;
  if has_function_privilege('authenticated', 'public.orders_payment_provider()', 'execute') then raise exception 'FAIL trigger fn executable'; end if;
  -- admin alert in English
  update profiles set locale = 'en' where id = u;
  insert into notifications (user_id, title, body) values (u, '⚠️ استرداد من لوحة ميسر', 'x');
  if (select title from notifications where user_id = u order by id desc limit 1) <> '⚠️ Refund made in the Moyasar dashboard' then
    raise exception 'FAIL moyasar notice text'; end if;
  update profiles set locale = 'ar' where id = u;
  update orders set status = 'cancelled' where id in (oc, ob);
  update app_settings set feature_mada = false where id = 1;
  raise notice 'ok 31: mada / moyasar';
end $$;
-- 33. store compliance: block users (messages, orders, chat list), reports notify admins, terms gate
reset role;
insert into conversations (id, kind) values ('00000000-0000-0000-0000-0000000003c1', 'consultation'), ('00000000-0000-0000-0000-0000000003c2', 'support');
insert into conversation_members (conversation_id, user_id) values
 ('00000000-0000-0000-0000-0000000003c1', '00000000-0000-0000-0000-00000000000b'),
 ('00000000-0000-0000-0000-0000000003c1', '00000000-0000-0000-0000-00000000000c'),
 ('00000000-0000-0000-0000-0000000003c2', '00000000-0000-0000-0000-00000000000a'),
 ('00000000-0000-0000-0000-0000000003c2', '00000000-0000-0000-0000-00000000000c');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare n int; begin
  insert into messages (conversation_id, kind, body) values ('00000000-0000-0000-0000-0000000003c1', 'text', 'قبل الحظر');
  begin perform block_user('00000000-0000-0000-0000-00000000000a'); raise exception 'FAIL blocked an admin';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into user_blocks (blocker_id, blocked_id) values (auth.uid(), '00000000-0000-0000-0000-00000000000b'); raise exception 'FAIL direct block insert';
  exception when insufficient_privilege then null; end;
  perform block_user('00000000-0000-0000-0000-00000000000b', 'إساءة');
  perform block_user('00000000-0000-0000-0000-00000000000b'); -- idempotent
  if (select count(*) from user_blocks) <> 1 then raise exception 'FAIL block row'; end if;
  if (select display_name from my_blocked_users() where user_id = '00000000-0000-0000-0000-00000000000b') is null then raise exception 'FAIL blocked list'; end if;
  begin insert into messages (conversation_id, kind, body) values ('00000000-0000-0000-0000-0000000003c1', 'text', 'x'); raise exception 'FAIL blocker messaged';
  exception when others then if sqlerrm <> 'user_blocked' then raise; end if; end;
  -- support still works
  insert into messages (conversation_id, kind, body) values ('00000000-0000-0000-0000-0000000003c2', 'text', 'مساعدة');
  select count(*) into n from my_conversations() where id = '00000000-0000-0000-0000-0000000003c1' and blocked and last_message_preview is null and unread = 0;
  if n <> 1 then raise exception 'FAIL chat list block flag'; end if;
  if (select blocked from my_conversations() where id = '00000000-0000-0000-0000-0000000003c2') then raise exception 'FAIL support flagged'; end if;
  -- terms: set once, server time, can't be cleared
  if (select terms_accepted_at from profiles where id = auth.uid()) is not null then raise exception 'FAIL terms default'; end if;
  update profiles set terms_accepted_at = '2000-01-01' where id = auth.uid();
  if (select terms_accepted_at from profiles where id = auth.uid()) < now() - interval '1 minute' then raise exception 'FAIL terms backdated'; end if;
  update profiles set terms_accepted_at = null where id = auth.uid();
  if (select terms_accepted_at from profiles where id = auth.uid()) is null then raise exception 'FAIL terms cleared'; end if;
  if accept_terms() is null then raise exception 'FAIL accept_terms'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if (select count(*) from user_blocks) <> 0 then raise exception 'FAIL blocked user sees block rows'; end if;
  begin insert into messages (conversation_id, kind, body) values ('00000000-0000-0000-0000-0000000003c1', 'text', 'x'); raise exception 'FAIL blocked user messaged';
  exception when others then if sqlerrm <> 'user_blocked' then raise; end if; end;
end $$;
reset role;
do $$ declare sid uuid; begin
  if not exists (select 1 from reports where reporter_id = '00000000-0000-0000-0000-00000000000c' and target_user_id = '00000000-0000-0000-0000-00000000000b' and reason like 'حظر المستخدم%') then
    raise exception 'FAIL block report'; end if;
  if (select count(*) from reports where reason like 'حظر المستخدم%' and reporter_id = '00000000-0000-0000-0000-00000000000c') <> 1 then raise exception 'FAIL duplicate block report'; end if;
  if not exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-00000000000a' and title = '🚩 بلاغ جديد' and data->>'type' = 'report') then
    raise exception 'FAIL admin not notified'; end if;
  update profiles set locale = 'en' where id = '00000000-0000-0000-0000-00000000000a';
  insert into reports (reporter_id, target_user_id, reason) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'abuse');
  if (select title from notifications where user_id = '00000000-0000-0000-0000-00000000000a' order by id desc limit 1) <> '🚩 New report' then raise exception 'FAIL report text en'; end if;
  update profiles set locale = 'ar' where id = '00000000-0000-0000-0000-00000000000a';
  select id into sid from services where mofaser_id = '00000000-0000-0000-0000-00000000000b' and kind = 'text' limit 1;
  begin
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, payment_method)
    values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b', sid, 'text', 'رأيت أني أطير فوق البحر', 5000, 'SAR', 20, 1000, 4000, 'card');
    raise exception 'FAIL order between blocked pair';
  exception when others then if sqlerrm <> 'user_blocked' then raise; end if; end;
  if has_function_privilege('anon', 'public.block_user(uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.blocked_between(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.conversation_blocked(uuid, uuid)', 'execute') then
    raise exception 'FAIL block function grants'; end if;
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  perform unblock_user('00000000-0000-0000-0000-00000000000b');
  insert into messages (conversation_id, kind, body) values ('00000000-0000-0000-0000-0000000003c1', 'text', 'بعد فك الحظر');
  if (select blocked from my_conversations() where id = '00000000-0000-0000-0000-0000000003c1') then raise exception 'FAIL unblock flag'; end if;
  raise notice 'ok 33: store compliance (blocks, reports, terms)';
end $$;
-- 35. Apple refresh tokens (for revocation on account deletion) are server-only
reset role;
insert into apple_tokens (user_id, refresh_token) values ('00000000-0000-0000-0000-00000000000c', 'r.secret');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin perform 1 from apple_tokens; raise exception 'FAIL apple tokens readable by the client';
  exception when insufficient_privilege then null; end;
  begin insert into apple_tokens (user_id, refresh_token) values (auth.uid(), 'x'); raise exception 'FAIL apple token written by the client';
  exception when insufficient_privilege then null; end;
  raise notice 'ok 35: apple tokens server-only';
end $$;
-- 36. security follow-ups: blocking ends following, push hosts allowlisted, Terms date not public
reset role;
insert into follows (follower_id, mofaser_id) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b')
  on conflict do nothing;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select block_user('00000000-0000-0000-0000-00000000000b');
select claim_web_push('https://evil.example/push/1', 'B' || repeat('a', 86), repeat('b', 22));
select claim_web_push('https://web.push.apple.com/QWxsb3dlZA', 'B' || repeat('a', 86), repeat('b', 22));
reset role;
do $$ begin
  if exists (select 1 from follows where follower_id = '00000000-0000-0000-0000-00000000000c' and mofaser_id = '00000000-0000-0000-0000-00000000000b') then
    raise exception 'FAIL follow kept after block'; end if;
  if exists (select 1 from web_push_subscriptions where endpoint like 'https://evil.example/%') then raise exception 'FAIL foreign push host accepted'; end if;
  if not exists (select 1 from web_push_subscriptions where endpoint like 'https://web.push.apple.com/%') then raise exception 'FAIL apple push host rejected'; end if;
  if has_column_privilege('anon', 'public.profiles', 'terms_accepted_at', 'select') then raise exception 'FAIL terms date readable by anon'; end if;
end $$;
delete from web_push_subscriptions;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select unblock_user('00000000-0000-0000-0000-00000000000b');
reset role;
do $$ begin raise notice 'ok 36: security follow-ups'; end $$;
-- 37. call recording cancelled: migration 035 removed everything migration 034 added
reset role;
do $$ begin
  if to_regclass('public.call_recordings') is not null or to_regclass('public.call_consents') is not null then raise exception 'FAIL recording tables left'; end if;
  if exists (select 1 from information_schema.columns where table_name = 'app_settings' and column_name = 'feature_call_recording') then raise exception 'FAIL recording switch left'; end if;
  if exists (select 1 from storage.buckets where id = 'call-recordings') then raise exception 'FAIL recordings bucket left'; end if;
  if to_regproc('public.recordings_expired') is not null then raise exception 'FAIL recordings_expired left'; end if;
  perform housekeeping();
  raise notice 'ok 37: call recording removed';
end $$;
-- 38. admin tools: features one by one, audit trail, request counts/search, order actions
reset role;
do $$ declare oid uuid; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, due_at)
  select '00000000-0000-0000-0000-00000000000c', s.mofaser_id, s.id, 'text', 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'paid', now() + interval '1 hour'
    from services s where s.kind = 'text' and s.active and coalesce(s.bundle_size, 1) = 1 limit 1 returning id into oid;
  perform set_config('test.o38', oid::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin perform admin_set_feature('offers', false); raise exception 'FAIL non-admin set feature';
  exception when insufficient_privilege then null; end;
  begin perform admin_order_counts(); raise exception 'FAIL non-admin counts';
  exception when insufficient_privilege then null; end;
  begin perform * from admin_search_orders(); raise exception 'FAIL non-admin search';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from admin_audit_log) then raise exception 'FAIL non-admin reads audit'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare c jsonb; oid uuid; st text; begin
  perform admin_set_feature('offers', false);
  if (select feature_offers from app_settings where id = 1) then raise exception 'FAIL feature not switched'; end if;
  perform admin_set_feature('offers', true);
  begin perform admin_set_feature('not_a_feature', true); raise exception 'FAIL unknown feature accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform admin_set_feature('x; drop table orders', true); raise exception 'FAIL injection accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from admin_audit_log where action = 'settings.update' and details ? 'feature_offers') < 2 then raise exception 'FAIL feature audit'; end if;

  c := admin_order_counts();
  if (c ->> 'total')::int < 1 then raise exception 'FAIL counts %', c; end if;
  if not exists (select 1 from admin_search_orders(null, null)) then raise exception 'FAIL search all'; end if;
  if exists (select 1 from admin_search_orders(array['refunded'], 'zzzz-no-match')) then raise exception 'FAIL search filter'; end if;

  -- actions on a fresh order (created by the server role, below)
  oid := current_setting('test.o38')::uuid;
  st := admin_order_action(oid, 'extend_deadline', 24);
  if (select due_at from orders where id = oid) < now() + interval '24 hours' then raise exception 'FAIL extend'; end if;
  begin perform admin_order_action(oid, 'extend_deadline', 999); raise exception 'FAIL extend limit';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform admin_order_action(oid, 'mark_completed'); raise exception 'FAIL completed unanswered';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
update orders set status = 'answered', answered_at = now() where id = current_setting('test.o38')::uuid;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare oid uuid := current_setting('test.o38')::uuid; begin
  if admin_order_action(oid, 'mark_completed') <> 'completed' then raise exception 'FAIL mark completed'; end if;
  begin perform admin_order_action(oid, 'cancel_unpaid'); raise exception 'FAIL cancel paid';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select count(*) from admin_audit_log where target_id = oid::text) <> 2 then raise exception 'FAIL order audit'; end if;
  -- account changes are audited
  update profiles set is_verified = not is_verified where id = '00000000-0000-0000-0000-00000000000b';
  update profiles set is_verified = not is_verified where id = '00000000-0000-0000-0000-00000000000b';
  if (select count(*) from admin_audit_log where action = 'user.update' and target_id = '00000000-0000-0000-0000-00000000000b' and details ? 'is_verified') < 2 then raise exception 'FAIL user audit'; end if;
  if not exists (select 1 from admin_audit_log where action = 'user.update' and details ? 'role') then raise exception 'FAIL role change audit'; end if;
  raise notice 'ok 38: admin tools';
end $$;
reset role;
-- 39. admin cancel of unpaid requests: refused while a card/mada checkout is open; dreamer notified otherwise
reset role;
do $$ declare a uuid; b uuid; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method, payment_intent_id)
  select '00000000-0000-0000-0000-00000000000c', s.mofaser_id, s.id, 'text', 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'pending_payment', 'card', 'pi_test_open'
    from services s where s.kind = 'text' and s.active and coalesce(s.bundle_size, 1) = 1 limit 1 returning id into a;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method)
  select '00000000-0000-0000-0000-00000000000c', s.mofaser_id, s.id, 'text', 'رأيت أني أطير فوق البحر', 3000, 'SAR', 20, 600, 2400, 'pending_payment', 'bank_transfer'
    from services s where s.kind = 'text' and s.active and coalesce(s.bundle_size, 1) = 1 limit 1 returning id into b;
  perform set_config('test.o39a', a::text, false);
  perform set_config('test.o39b', b::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  begin perform admin_order_action(current_setting('test.o39a')::uuid, 'cancel_unpaid'); raise exception 'FAIL cancelled with open checkout';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if admin_order_action(current_setting('test.o39b')::uuid, 'cancel_unpaid') <> 'cancelled' then raise exception 'FAIL bank cancel'; end if;
end $$;
reset role;
do $$ begin
  if (select status from orders where id = current_setting('test.o39a')::uuid) <> 'pending_payment' then raise exception 'FAIL open checkout order changed'; end if;
  if not exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-00000000000c'
                  and data ->> 'order_id' = current_setting('test.o39b')) then raise exception 'FAIL dreamer not notified of cancel'; end if;
  raise notice 'ok 39: admin cancel unpaid';
end $$;
reset role;
select housekeeping();
-- 40. Brand: no moon/sparkle symbols in system texts (migration 37)
do $$ begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ '[🌙✨]')
     or exists (select 1 from pg_trigger where not tgisinternal and pg_get_triggerdef(oid) ~ '[🌙✨]') then
    raise exception 'FAIL sky symbols in SQL texts'; end if;
  if exists (select 1 from notifications where title ~ '[🌙✨]' or body ~ '[🌙✨]')
     or exists (select 1 from messages where body ~ '[🌙✨]') then raise exception 'FAIL sky symbols sent to users'; end if;
  if has_function_privilege('anon', 'public.share_to_public_feed(uuid)', 'execute') then raise exception 'FAIL grants changed by migration 37'; end if;
  raise notice 'ok 40: brand texts without sky symbols';
end $$;
-- 41. Reply-deadline reminder: once per deadline, only when close, again after an extension (migration 38)
do $$ declare soon uuid; far uuid; short uuid; done uuid; late uuid; m uuid; svc uuid; loc text; ids uuid[]; got uuid[]; i int; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  perform remind_order_deadlines(); -- clear orders left by the tests above
  select s.mofaser_id, s.id into m, svc from services s
   where s.kind = 'text' and s.active and coalesce(s.bundle_size, 1) = 1 limit 1;
  select locale into loc from profiles where id = m;
  for i in 1..5 loop
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method)
    values ('00000000-0000-0000-0000-00000000000c', m, svc, 'text', 'رأيت أني أمشي في بستان', 3000, 'SAR', 20, 600, 2400, 'pending_payment', 'card')
    returning id into soon;
    ids := ids || soon;
  end loop;
  soon := ids[1]; far := ids[2]; short := ids[3]; done := ids[4]; late := ids[5];
  update orders set status = 'paid', paid_at = now() - interval '23 hours', due_at = now() + interval '1 hour' where id = soon;
  update orders set status = 'paid', paid_at = now() - interval '4 hours', due_at = now() + interval '20 hours' where id = far;
  update orders set status = 'paid', paid_at = now(), due_at = now() + interval '1 hour' where id = short;
  update orders set status = 'answered', answered_at = now(), paid_at = now() - interval '23 hours', due_at = now() + interval '1 hour' where id = done;
  update orders set status = 'paid', paid_at = now() - interval '25 hours', due_at = now() - interval '1 hour' where id = late;

  update profiles set locale = 'ar' where id = m;
  if remind_order_deadlines() <> 1 then raise exception 'FAIL reminder count'; end if;
  select array_agg((data ->> 'order_id')::uuid) into got from notifications
   where user_id = m and title = 'اقترب موعد الرد' and (data ->> 'order_id')::uuid = any (ids);
  if got is distinct from array[soon] then raise exception 'FAIL reminded %', got; end if;
  if remind_order_deadlines() <> 0 then raise exception 'FAIL reminded twice'; end if;

  -- half time reached on the 1-hour order; an in-progress order and an extended deadline are reminded too
  update orders set paid_at = now() - interval '31 minutes', due_at = now() + interval '29 minutes' where id = short;
  update orders set status = 'in_progress', due_at = now() + interval '90 minutes' where id = soon;
  update profiles set locale = 'en' where id = m;
  if remind_order_deadlines() <> 2 then raise exception 'FAIL second reminders'; end if;
  if (select count(*) from notifications where user_id = m and title = 'Reply deadline is close'
        and body like 'One of your requests%' and (data ->> 'order_id')::uuid in (soon, short)) <> 2 then
    raise exception 'FAIL English reminder'; end if;
  update profiles set locale = loc where id = m;

  if has_function_privilege('authenticated', 'public.remind_order_deadlines()', 'execute') then
    raise exception 'FAIL clients can run reminders'; end if;
  raise notice 'ok 41: deadline reminder';
end $$;
-- 42. An order closed automatically after 72h can still be rated, once, by its dreamer only
do $$ declare m uuid; svc uuid; o uuid; other uuid; n int; begin
  select s.mofaser_id, s.id into m, svc from services s
   where s.kind = 'text' and s.active and coalesce(s.bundle_size, 1) = 1 limit 1;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method)
  values ('00000000-0000-0000-0000-00000000000c', m, svc, 'text', 'رأيت أني أزرع نخلة', 3000, 'SAR', 20, 600, 2400, 'pending_payment', 'card')
  returning id into o;
  update orders set status = 'answered', answered_at = now() - interval '73 hours' where id = o;
  perform housekeeping();
  if (select status from orders where id = o) <> 'completed' then raise exception 'FAIL not auto-completed'; end if;
  select rating_count into n from profiles where id = m;

  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
  begin insert into reviews (order_id, user_id, mofaser_id, rating) values (o, auth.uid(), m, 1); raise exception 'FAIL stranger rated';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  select id into other from profiles where id <> m limit 1;
  begin insert into reviews (order_id, user_id, mofaser_id, rating) values (o, auth.uid(), other, 1); raise exception 'FAIL rated another interpreter';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into reviews (order_id, user_id, mofaser_id, rating) values (o, auth.uid(), m, 4);
  begin insert into reviews (order_id, user_id, mofaser_id, rating) values (o, auth.uid(), m, 5); raise exception 'FAIL rated twice';
  exception when unique_violation then null; end;

  if (select rating_count from profiles where id = m) <> n + 1 then raise exception 'FAIL rating count'; end if;
  raise notice 'ok 42: rate an auto-completed order';
end $$;
-- 43. Booked-call reminder: both sides once per booked time, again after rescheduling (migration 39)
do $$ declare m uuid; svc uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; soon uuid; far uuid; gone uuid; o uuid; ids uuid[]; i int; loc_m text; loc_u text; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  update app_settings set feature_voice_calls = true;
  delete from user_blocks;
  select mofaser_id, id into m, svc from services where kind = 'voice_call' limit 1;
  select locale into loc_m from profiles where id = m;
  select locale into loc_u from profiles where id = u;
  update profiles set locale = 'ar' where id = m;
  update profiles set locale = 'en' where id = u;
  for i in 1..3 loop
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method)
    values (u, m, svc, 'voice_call', 'رأيت أني أقرأ في كتاب', 9000, 'SAR', 20, 1800, 7200, 'pending_payment', 'card')
    returning id into o;
    update orders set status = 'paid', paid_at = now(), due_at = now() + interval '1 day' where id = o;
    ids := ids || o;
  end loop;
  soon := ids[1]; far := ids[2]; gone := ids[3];
  insert into call_slots (mofaser_id, starts_at, order_id) values
    (m, now() + interval '25 minutes', soon), (m, now() + interval '3 hours', far),
    (m, now() + interval '20 minutes', gone), (m, now() + interval '10 minutes', null);
  update orders set status = 'answered', answered_at = now() where id = gone;

  update app_settings set feature_voice_calls = false;
  if remind_booked_calls() <> 0 then raise exception 'FAIL reminded with calls switched off'; end if;
  update app_settings set feature_voice_calls = true;
  insert into user_blocks (blocker_id, blocked_id) values (u, m);
  if remind_booked_calls() <> 0 then raise exception 'FAIL reminded a blocked pair'; end if;
  delete from user_blocks where blocker_id = u and blocked_id = m;

  if remind_booked_calls() <> 2 then raise exception 'FAIL call reminder count'; end if;
  if not exists (select 1 from notifications where user_id = m and title = 'اقترب موعد المكالمة' and (data ->> 'order_id')::uuid = soon)
    then raise exception 'FAIL interpreter not reminded'; end if;
  if not exists (select 1 from notifications where user_id = u and title = 'Your call is coming up'
                  and body like 'Your booked call%' and (data ->> 'order_id')::uuid = soon)
    then raise exception 'FAIL dreamer not reminded in English'; end if;
  if remind_booked_calls() <> 0 then raise exception 'FAIL call reminded twice'; end if;

  update call_slots set starts_at = now() + interval '28 minutes' where order_id = soon; -- another time
  if remind_booked_calls() <> 2 then raise exception 'FAIL no reminder after rescheduling'; end if;

  update profiles set locale = loc_m where id = m;
  update profiles set locale = loc_u where id = u;
  if has_function_privilege('authenticated', 'public.remind_booked_calls()', 'execute') then
    raise exception 'FAIL clients can run call reminders'; end if;
  raise notice 'ok 43: booked-call reminder';
end $$;
-- 44. Unbooked-call reminder: the dreamer once, only when a bookable time exists (migration 40)
do $$ declare m uuid; svc uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; o uuid; ids uuid[]; i int; loc_u text; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  update app_settings set feature_voice_calls = true;
  delete from user_blocks;
  select mofaser_id, id into m, svc from services where kind = 'voice_call' limit 1;
  select locale into loc_u from profiles where id = u;
  update profiles set locale = 'en' where id = u;
  update orders set booking_reminded_at = now() where service_kind = 'voice_call'; -- leave earlier tests' orders out
  delete from call_slots where mofaser_id = m and order_id is null;
  -- 1 unbooked, 2 booked, 3 already called, 4 answered, 5 paid just now
  for i in 1..5 loop
    insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method)
    values (u, m, svc, 'voice_call', 'رأيت أني أمشي في حديقة', 9000, 'SAR', 20, 1800, 7200, 'pending_payment', 'card')
    returning id into o;
    update orders set status = 'paid', paid_at = now() - interval '2 hours', due_at = now() + interval '1 day' where id = o;
    ids := ids || o;
  end loop;
  insert into call_slots (mofaser_id, starts_at, order_id) values (m, now() + interval '5 hours', ids[2]);
  insert into call_sessions (order_id, conversation_id, ends_at)
    values (ids[3], (select id from conversations limit 1), null);
  update orders set status = 'answered', answered_at = now() where id = ids[4];
  update orders set paid_at = now() where id = ids[5];

  if remind_unbooked_calls() <> 0 then raise exception 'FAIL reminded without open times'; end if;
  insert into call_slots (mofaser_id, starts_at) values
    (m, now() + interval '10 minutes'); -- too soon to book
  if remind_unbooked_calls() <> 0 then raise exception 'FAIL reminded with no usable time'; end if;
  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '2 days'); -- after the deadline: booking extends it (migration 41)
  update orders set due_at = now() - interval '1 minute' where id = ids[1];
  if remind_unbooked_calls() <> 0 then raise exception 'FAIL reminded an overdue order'; end if;
  update orders set due_at = now() + interval '1 day' where id = ids[1];

  update app_settings set feature_voice_calls = false;
  if remind_unbooked_calls() <> 0 then raise exception 'FAIL booking reminder with calls switched off'; end if;
  update app_settings set feature_voice_calls = true;
  insert into user_blocks (blocker_id, blocked_id) values (u, m);
  if remind_unbooked_calls() <> 0 then raise exception 'FAIL booking reminder for a blocked pair'; end if;
  delete from user_blocks where blocker_id = u and blocked_id = m;

  if remind_unbooked_calls() <> 1 then raise exception 'FAIL booking reminder count'; end if;
  if not exists (select 1 from notifications where user_id = u and title = 'Book your call time'
                  and body like 'Your paid call%' and (data ->> 'order_id')::uuid = ids[1])
    then raise exception 'FAIL dreamer not reminded to book'; end if;
  if remind_unbooked_calls() <> 0 then raise exception 'FAIL booking reminded twice'; end if;

  update orders set paid_at = now() - interval '61 minutes' where id = ids[5];
  update profiles set locale = 'ar' where id = u;
  if remind_unbooked_calls() <> 1 then raise exception 'FAIL no reminder after an hour'; end if;
  if not exists (select 1 from notifications where user_id = u and title = 'احجز موعد مكالمتك' and (data ->> 'order_id')::uuid = ids[5])
    then raise exception 'FAIL Arabic booking reminder'; end if;

  update profiles set locale = loc_u where id = u;
  if has_function_privilege('authenticated', 'public.remind_unbooked_calls()', 'execute') then
    raise exception 'FAIL clients can run booking reminders'; end if;
  raise notice 'ok 44: unbooked-call reminder';
end $$;
-- 45. Booking a call after the deadline moves the deadline, so the order is not refunded first (migration 41)
do $$ declare m uuid; svc uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; o uuid; near uuid; far uuid; mid uuid; d timestamptz := now() + interval '1 day'; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  select mofaser_id, id into m, svc from services where kind = 'voice_call' limit 1;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method, call_minutes)
  values (u, m, svc, 'voice_call', 'رأيت أني أصعد جبلا', 9000, 'SAR', 20, 1800, 7200, 'pending_payment', 'card', 30)
  returning id into o;
  update orders set status = 'paid', paid_at = now(), due_at = d where id = o;
  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '7 hours') returning id into near;
  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '3 days 1 hour') returning id into far;
  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '5 days 1 hour') returning id into mid;

  perform pg_temp.as_user(u::text);
  perform book_call_slot(o, near);
  if (select due_at from orders where id = o) <> d then raise exception 'FAIL deadline moved for an early call'; end if;
  perform book_call_slot(o, far);
  if (select due_at from orders where id = o) <> now() + interval '3 days 4 hours 30 minutes' then raise exception 'FAIL deadline does not cover the call'; end if;
  begin perform book_call_slot(o, gen_random_uuid()); raise exception 'FAIL booked an unknown slot';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select order_id from call_slots where id = far) is distinct from o then raise exception 'FAIL failed booking lost the old one'; end if;
  perform book_call_slot(o, near);
  if (select due_at from orders where id = o) <> d then raise exception 'FAIL deadline not restored for an earlier call'; end if;

  -- An admin extension made after the booking is kept
  perform book_call_slot(o, far);
  update orders set due_at = due_at + interval '1 day' where id = o;
  perform book_call_slot(o, near);
  if (select due_at from orders where id = o) <> now() + interval '4 days 4 hours 30 minutes' then raise exception 'FAIL admin extension lost'; end if;
  perform book_call_slot(o, mid);
  if (select due_at from orders where id = o) <> now() + interval '5 days 4 hours 30 minutes' then raise exception 'FAIL second extension'; end if;
  raise notice 'ok 45: booking a call covers the deadline';
end $$;
-- 46. An interpreter releases a booked call time (migration 42)
do $$ declare m uuid; svc uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; o uuid; s uuid; n integer; loc text; d timestamptz := now() + interval '2 days'; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  select mofaser_id, id into m, svc from services where kind = 'voice_call' limit 1;
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method, call_minutes)
  values (u, m, svc, 'voice_call', 'رأيت أني أعبر نهرا', 9000, 'SAR', 20, 1800, 7200, 'pending_payment', 'card', 30)
  returning id into o;
  update orders set status = 'paid', paid_at = now(), due_at = d where id = o;
  select locale into loc from profiles where id = u;
  update profiles set locale = 'ar' where id = u;

  -- The deadline from before the booking comes back
  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '6 days 2 hours') returning id into s;
  perform pg_temp.as_user(u::text);
  perform book_call_slot(o, s);
  begin perform release_call_slot(s); raise exception 'FAIL dreamer released the time';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform pg_temp.as_user(m::text);
  perform release_call_slot(s);
  if exists (select 1 from call_slots where id = s) then raise exception 'FAIL time not removed'; end if;
  if (select due_at from orders where id = o) <> d then raise exception 'FAIL deadline not set back'; end if;
  select count(*) into n from notifications where user_id = u and title = 'اختر موعدًا آخر لمكالمتك' and data->>'order_id' = o::text;
  if n <> 1 then raise exception 'FAIL dreamer not notified: %', n; end if;
  begin perform release_call_slot(s); raise exception 'FAIL released twice';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- A deadline that is almost over leaves a day to choose again; English text keeps the time
  update profiles set locale = 'en' where id = u;
  update orders set due_at = now() + interval '1 hour' where id = o;
  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '6 days 3 hours') returning id into s;
  perform pg_temp.as_user(u::text);
  perform book_call_slot(o, s);
  perform pg_temp.as_user(m::text);
  perform release_call_slot(s);
  if (select due_at from orders where id = o) <> now() + interval '24 hours' then raise exception 'FAIL no time to choose again'; end if;
  if not exists (select 1 from notifications where user_id = u and title = 'Choose another call time' and body ~ 'call on \d{4}-\d\d-\d\d \d\d:\d\d\.') then
    raise exception 'FAIL English text'; end if;

  -- Not once the call time has passed or the paid minutes have started
  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '6 days 4 hours') returning id into s;
  update call_slots set order_id = o, starts_at = now() - interval '5 minutes' where id = s;
  begin perform release_call_slot(s); raise exception 'FAIL released a missed call';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update call_slots set starts_at = now() + interval '6 days 4 hours' where id = s;
  insert into call_sessions (order_id, conversation_id, ends_at)
  values (o, (select conversation_id from orders where conversation_id is not null limit 1), now() + interval '30 minutes');
  begin perform release_call_slot(s); raise exception 'FAIL released a call that took place';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (select order_id from call_slots where id = s) is distinct from o then raise exception 'FAIL refused release changed the booking'; end if;
  if has_function_privilege('anon', 'public.release_call_slot(uuid)', 'execute') then raise exception 'FAIL anon can release'; end if;
  update profiles set locale = loc where id = u;
  raise notice 'ok 46: interpreter releases a booked call time';
end $$;
-- 47. New call times: the dreamer once, only when no earlier time was left to choose (migration 43)
do $$ declare m uuid; svc uuid; u uuid := '00000000-0000-0000-0000-00000000000c'; o uuid; s uuid; n integer; loc text; begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  select mofaser_id, id into m, svc from services where kind = 'voice_call' limit 1;
  delete from call_slots where mofaser_id = m and order_id is null;
  update orders set booking_reminded_at = null where service_kind = 'voice_call'; -- leave earlier tests' orders out
  insert into orders (user_id, mofaser_id, service_id, service_kind, dream_text, price_cents, currency, commission_percent, commission_cents, mofaser_earnings_cents, status, payment_method, call_minutes)
  values (u, m, svc, 'voice_call', 'رأيت أني أصعد جبلا', 9000, 'SAR', 20, 1800, 7200, 'pending_payment', 'card', 30)
  returning id into o;
  update orders set status = 'paid', paid_at = now(), due_at = now() + interval '2 days' where id = o;
  select locale into loc from profiles where id = u;
  update profiles set locale = 'en' where id = u;

  insert into call_slots (mofaser_id, starts_at) values (m, now() + interval '8 days') returning id into s;
  if notify_new_call_times() <> 0 then raise exception 'FAIL new times before the first reminder'; end if;
  perform pg_temp.as_user(u::text);
  perform book_call_slot(o, s);
  perform pg_temp.as_user(m::text);
  perform release_call_slot(s);
  perform set_config('request.jwt.claim.role', 'service_role', false);
  if notify_new_call_times() <> 0 then raise exception 'FAIL new times without any time'; end if;

  -- Everything here has the same now(), so created_at is set by hand
  insert into call_slots (mofaser_id, starts_at, created_at) values (m, now() + interval '8 days 1 hour', now() - interval '1 hour') returning id into s;
  insert into call_slots (mofaser_id, starts_at, created_at) values
    (m, now() + interval '8 days 2 hours', now() + interval '1 minute'), (m, now() + interval '8 days 3 hours', now() + interval '1 minute');
  if notify_new_call_times() <> 0 then raise exception 'FAIL notified while an earlier time was open'; end if;
  delete from call_slots where id = s;
  update app_settings set feature_voice_calls = false;
  if notify_new_call_times() <> 0 then raise exception 'FAIL new times with calls switched off'; end if;
  update app_settings set feature_voice_calls = true;
  update orders set due_at = now() - interval '1 minute' where id = o;
  if notify_new_call_times() <> 0 then raise exception 'FAIL new times for an overdue order'; end if;
  update orders set due_at = now() + interval '2 days' where id = o;
  insert into user_blocks (blocker_id, blocked_id) values (u, m);
  if notify_new_call_times() <> 0 then raise exception 'FAIL new times for a blocked pair'; end if;
  delete from user_blocks where blocker_id = u and blocked_id = m;

  if notify_new_call_times() <> 1 then raise exception 'FAIL new times not sent'; end if;
  if notify_new_call_times() <> 0 then raise exception 'FAIL new times sent twice'; end if;
  select count(*) into n from notifications where user_id = u and title = 'New times for your call' and data->>'order_id' = o::text;
  if n <> 1 then raise exception 'FAIL new times notifications: %', n; end if;

  -- A time released later allows one more
  update orders set booking_reminded_at = now() + interval '30 seconds' where id = o;
  if notify_new_call_times() <> 1 then raise exception 'FAIL no new times after another release'; end if;

  -- Not when a time is booked
  update orders set new_times_notified_at = null where id = o;
  update call_slots set order_id = o where mofaser_id = m and starts_at = now() + interval '8 days 2 hours';
  if notify_new_call_times() <> 0 then raise exception 'FAIL new times for a booked call'; end if;
  update profiles set locale = loc where id = u;
  if has_function_privilege('authenticated', 'public.notify_new_call_times()', 'execute') then raise exception 'FAIL clients can run new times'; end if;
  raise notice 'ok 47: new call times';
end $$;
-- 48. Weekly call times: one insert as the app sends it (RLS on), existing times skipped, limit kept
do $$ declare m uuid; n integer; open integer; base timestamptz := date_trunc('hour', now()) + interval '9 days 7 minutes'; begin
  select mofaser_id into m from services where kind = 'voice_call' limit 1;
  delete from call_slots where mofaser_id = m and order_id is null;
  perform pg_temp.as_user(m::text);
  set local role authenticated;
  insert into call_slots (mofaser_id, starts_at) values (m, base + interval '7 days');
  with added as (
    insert into call_slots (mofaser_id, starts_at) select m, base + i * interval '7 days' from generate_series(0, 3) i
    on conflict (mofaser_id, starts_at) do nothing returning id
  ) select count(*) into n from added;
  if n <> 3 then raise exception 'FAIL weekly times added: %', n; end if;
  with added as (
    insert into call_slots (mofaser_id, starts_at) select m, base + i * interval '7 days' from generate_series(0, 3) i
    on conflict (mofaser_id, starts_at) do nothing returning id
  ) select count(*) into n from added;
  if n <> 0 then raise exception 'FAIL weekly times added twice: %', n; end if;

  -- The limit also counts the rows of the same insert, and a refused insert adds nothing
  select count(*) into open from call_slots where mofaser_id = m and starts_at > now();
  insert into call_slots (mofaser_id, starts_at) select m, base + i * interval '1 minute' from generate_series(1, 98 - open) i;
  begin
    insert into call_slots (mofaser_id, starts_at) select m, base + interval '1 day' + i * interval '7 days' from generate_series(0, 3) i
    on conflict (mofaser_id, starts_at) do nothing;
    raise exception 'FAIL weekly times passed the limit';
  exception when others then if sqlerrm <> 'too many open slots' then raise; end if; end;
  select count(*) into n from call_slots where mofaser_id = m and starts_at > now();
  if n <> 98 then raise exception 'FAIL refused weekly insert left rows: %', n; end if;
  reset role;
  delete from call_slots where mofaser_id = m and order_id is null;
  raise notice 'ok 48: weekly call times';
end $$;

-- 49. Suspend and close a report: an admin gets the changed row back, a non-admin's update changes nothing
-- without raising (the admin screen treats "no row" as refused)
do $$ declare a uuid := '00000000-0000-0000-0000-00000000000a'; u uuid := gen_random_uuid(); x uuid := gen_random_uuid(); r uuid; n integer; begin
  insert into auth.users (id, email) values (u, 'reported@x.com'), (x, 'other@x.com');
  insert into reports (reporter_id, target_user_id, reason) values (x, u, 'spam') returning id into r;
  perform pg_temp.as_user(x::text);
  set local role authenticated;
  with c as (update profiles set is_suspended = true where id = u returning id) select count(*) into n from c;
  if n <> 0 then raise exception 'FAIL non-admin suspended a user'; end if;
  with c as (update reports set resolved = true where id = r returning id) select count(*) into n from c;
  if n <> 0 then raise exception 'FAIL non-admin closed a report'; end if;
  perform pg_temp.as_user(a::text);
  with c as (update profiles set is_suspended = true where id = u returning id) select count(*) into n from c;
  if n <> 1 then raise exception 'FAIL admin suspension returned % rows', n; end if;
  with c as (update reports set resolved = true where id = r returning id) select count(*) into n from c;
  if n <> 1 then raise exception 'FAIL admin report close returned % rows', n; end if;
  reset role;
  if not (select is_suspended from profiles where id = u) or not (select resolved from reports where id = r) then
    raise exception 'FAIL suspension or report not saved'; end if;
  raise notice 'ok 49: suspend and close a report';
end $$;
reset role;
\echo ALL FLOW TESTS PASSED
