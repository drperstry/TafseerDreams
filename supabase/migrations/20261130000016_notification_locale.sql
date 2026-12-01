-- Server-side notification texts in the recipient's language.
-- All system notifications are written in Arabic (SQL functions and Edge Functions).
-- One BEFORE INSERT trigger on public.notifications translates the known system
-- texts when the recipient's profiles.locale is 'en'. Push dispatch reads the stored
-- row, so the push and the in-app list both get the translated text.
-- User-written text (messages, offers, broadcasts, complaint bodies) only matches
-- exact system phrases, so it is never changed. Cost: one PK lookup per insert.

create or replace function public.notification_text_en(t text) returns text
language sql immutable parallel safe set search_path = public as $$
  select case
    -- fixed titles / bodies
    when t = 'تم قبولك كمفسر' then 'You are now an interpreter'
    when t = 'تم رفض طلب الانضمام' then 'Your application was declined'
    when t = 'وصل تفسير رؤياك' then 'Your dream interpretation arrived'
    when t = 'اضغط لقراءة التفسير' then 'Tap to read the interpretation'
    when t = 'رسالة جديدة' then 'New message'
    when t = '🎤 رسالة صوتية' then '🎤 Voice message'
    when t = '✨ نُشرت قصتك في «رؤى تحققت»' then '✨ Your story was published in "Dreams Fulfilled"'
    when t = 'لم تُنشر قصتك' then 'Your story was not published'
    when t = 'شكرًا لمشاركتك، قصتك تلهم غيرك' then 'Thank you for sharing, your story inspires others'
    when t = 'يمكنك تعديلها وإرسالها مرة أخرى' then 'You can edit it and send it again'
    when t = '✨ رؤيا تحققت من تفسيرك' then '✨ A dream you interpreted came true'
    when t = '✨ قصة رؤيا تحققت بانتظار المراجعة' then '✨ Fulfilled-dream story awaiting review'
    when t = 'تم حجز موعد مكالمة' then 'A call was booked'
    when t = '🏦 حوالة بنكية بانتظار التأكيد' then '🏦 Bank transfer awaiting confirmation'
    when t = 'تم تأكيد الحوالة' then 'Transfer confirmed'
    when t = 'وصلت حوالتك وأُرسلت رؤياك للمفسر' then 'We received your transfer and sent your dream to the interpreter'
    when t = 'لم نستلم الحوالة' then 'Transfer not received'
    when t = 'تواصل مع الدعم إن كنت حوّلت المبلغ' then 'Contact support if you already sent the money'
    when t = 'تم استرداد المبلغ' then 'Refund issued'
    when t = 'أعدنا لك قيمة الطلب كاملة' then 'We refunded the full amount of your order'
    when t = 'تم إلغاء طلب' then 'An order was cancelled'
    when t = 'انتهت مهلة الرد' then 'The reply deadline passed'
    when t = 'ألغت الإدارة الطلب' then 'The admin cancelled the order'
    when t = '📞 مكالمة واردة' then '📞 Incoming call'
    when t = '⚠️ اعتراض على عملية دفع' then '⚠️ Payment dispute'
    -- numbered complaint texts
    when t ~ '^الشكوى #\d+$' then regexp_replace(t, '^الشكوى #(\d+)$', 'Complaint #\1')
    when t ~ '^📮 شكوى جديدة #\d+$' then regexp_replace(t, '^📮 شكوى جديدة #(\d+)$', '📮 New complaint #\1')
    when t ~ '^📮 رد على الشكوى #\d+$' then regexp_replace(t, '^📮 رد على الشكوى #(\d+)$', '📮 Reply on complaint #\1')
    when t ~ '^📮 شكوى واتساب #\d+$' then regexp_replace(t, '^📮 شكوى واتساب #(\d+)$', '📮 WhatsApp complaint #\1')
    when t ~ '^📮 رد واتساب على #\d+$' then regexp_replace(t, '^📮 رد واتساب على #(\d+)$', '📮 WhatsApp reply on #\1')
    when t ~ '^⏰ شكوى #\d+ بلا رد منذ 24 ساعة$' then regexp_replace(t, '^⏰ شكوى #(\d+) بلا رد منذ 24 ساعة$', '⏰ Complaint #\1 unanswered for 24h')
    -- complaint status update (first line is the system status; an admin note may follow)
    when t ~ '^حالة الشكوى #\d+: (مفتوحة|قيد المراجعة|تم الحل|مرفوضة)(\n|$)' then
      regexp_replace(regexp_replace(regexp_replace(regexp_replace(
        regexp_replace(t, '^حالة الشكوى #(\d+): ', 'Complaint #\1 status: '),
        '^(Complaint #\d+ status: )مفتوحة', '\1open'),
        '^(Complaint #\d+ status: )قيد المراجعة', '\1in review'),
        '^(Complaint #\d+ status: )تم الحل', '\1resolved'),
        '^(Complaint #\d+ status: )مرفوضة', '\1rejected')
    else t end;
$$;
revoke execute on function public.notification_text_en(text) from public, anon, authenticated;

create or replace function public.localize_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select locale from public.profiles where id = new.user_id) = 'en' then
    new.title := public.notification_text_en(new.title);
    new.body := public.notification_text_en(new.body);
  end if;
  return new;
end $$;
revoke execute on function public.localize_notification() from public, anon, authenticated;

create trigger notifications_localize before insert on public.notifications
  for each row execute function public.localize_notification();
